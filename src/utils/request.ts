/**
 * 请求封装（基于 `uni.request`）。
 *
 * <p>与门户/后台的 `utils/request.ts` 职责一致：统一基地址、带 token、统一错误提示、
 * 401 自动登出。差异是这里用 `uni.request` 而不是 axios —— 小程序没有 XHR/fetch，
 * 所有网络请求都要走 uni 的封装。
 *
 * <h3>几个刻意的设计</h3>
 * <ol>
 *   <li><b>不吞异常</b>：失败处理只负责"提示 + 整理错误"，错误仍然要走到 `reject`，
 *       调用方能 catch。只提示不抛会导致页面拿到 undefined 继续渲染，
 *       问题被推到很后面才暴露。</li>
 *   <li><b>401 只处理一次</b>：并发请求同时 401 时，若每个都跳登录会连跳多次。
 *       用一个标记位保证只处理一次。</li>
 *   <li><b>业务码与 HTTP 码分开看</b>：后端统一响应体是 `{ code, msg, data, requestId }`，
 *       HTTP 200 也可能是业务失败，所以两者都要判断；两者不一致时**以信封为准**
 *       （这样才能把后端那句给用户看的 `msg` 带出来）。</li>
 *   <li><b>Promise 一定要 settle</b>：失败路径用 `reject()`，**绝不在
 *       `uni.request` 的 success 回调里 throw** —— 那个回调是宿主调的，
 *       抛出去不会 reject 外层 Promise，调用方的 `catch`/`finally` 永不执行，
 *       页面会停在"加载中"且不报错。见 {@link buildFailure} 的注释。</li>
 * </ol>
 */

import { getApiHost, isDebug } from '@/config/env'
import { useUserStore } from '@/stores/user'

/** 后端统一响应体（`{code, msg, data, requestId}`，成功码 200） */
export interface ApiResult<T> {
  code: number
  msg?: string
  data: T
  /**
   * 请求 id，同时回在响应头 `X-Request-Id` 里。
   *
   * <p>后端日志按它索引 —— 用户报障时带上这个值能直接定位到那一条日志。
   * 500 这类"服务内部错误"后端**不返回堆栈**（堆栈只进服务端日志），
   * 所以这个 id 是排查的唯一入口，值得占一个字段。
   */
  requestId?: string
}

/** 请求可选参数 */
export interface RequestOptions {
  /** 请求方法，默认 GET */
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  /** 查询参数（会被拼到 url 上，自动 encode） */
  params?: Record<string, string | number | boolean | undefined | null>
  /** 请求体 */
  data?: unknown
  /** 是否携带 token，默认 true */
  auth?: boolean
  /** 是否在失败时自动 toast，默认 true（静默请求可传 false） */
  toast?: boolean
  /** 超时（毫秒），默认 15s */
  timeout?: number
}

/** 业务异常：调用方可以据此区分"网络失败"与"业务失败" */
export class ApiError extends Error {
  readonly code: number

  constructor(code: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.code = code
  }
}

/** 并发 401 只处理一次 */
let handlingUnauthorized = false

/** 拼查询串 */
function buildQuery(params: RequestOptions['params']): string {
  if (!params) {
    return ''
  }
  const parts: string[] = []
  Object.entries(params).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') {
      return
    }
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
  })
  return parts.length ? `?${parts.join('&')}` : ''
}

/**
 * 统一失败处理：提示 + 401 登出。
 *
 * <h3>⚠️ 为什么是 `return` 而不是 `throw`（这是实测踩出来的坑）</h3>
 * 这个函数原来 `throw`。在普通函数里没问题，但它是在 `uni.request` 的
 * **success 回调**里被调用的 —— 那个回调由小程序宿主（原生层）调用，
 * 抛出去的异常**不会**变成外层 `new Promise` 的 reject，而是被宿主当成
 * 未捕获异常吞掉。
 *
 * 后果很隐蔽：业务失败时 toast 照常弹（用户看到"课程不存在"），
 * 但调用方的 `catch` / `finally` **永远不执行** —— 加载态一直转、
 * "支付中"永远不解除、上拉加载再也回不来。而且不报错、不留日志。
 *
 * 所以这里改成**返回**错误对象，由调用方 `reject(err)`：
 * Promise 一定 settle，`finally` 一定执行。这条对"加载态"类 UI 是硬要求。
 */
function buildFailure(statusCode: number, businessCode: number, message: string, toast: boolean): ApiError {
  if (statusCode === 401 || businessCode === 401) {
    // 只在第一次 401 时跳登录，避免并发请求连续弹窗/连续跳转
    if (!handlingUnauthorized) {
      handlingUnauthorized = true
      const userStore = useUserStore()
      userStore.clear()
      uni.showToast({ title: '登录已过期，请重新登录', icon: 'none' })
      // 延迟跳转，让 toast 能被看到
      setTimeout(() => {
        uni.navigateTo({ url: '/pages/login/index' })
        handlingUnauthorized = false
      }, 800)
    }
    return new ApiError(401, '登录已过期')
  }

  if (toast) {
    uni.showToast({ title: message, icon: 'none', duration: 2000 })
  }
  return new ApiError(businessCode, message)
}

/**
 * 发起请求。
 *
 * @returns 业务数据（已从统一响应体里取出 `data`）
 */
export function request<T = unknown>(url: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', params, data, auth = true, toast = true, timeout = 15000 } = options

  const header: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  if (auth) {
    const { token } = useUserStore()
    if (token) {
      header.Authorization = token
    }
  }

  const fullUrl = `${getApiHost()}${url}${buildQuery(params)}`

  if (isDebug()) {
    // eslint-disable-next-line no-console -- 调试日志受 isDebug() 控制，生产环境不会执行
    console.debug(`[request] ${method} ${fullUrl}`, data ?? '')
  }

  return new Promise<T>((resolve, reject) => {
    uni.request({
      url: fullUrl,
      method,
      data: data as string | object | ArrayBuffer | undefined,
      header,
      timeout,
      success: (res) => {
        const statusCode = res.statusCode

        if (isDebug()) {
          // eslint-disable-next-line no-console -- 受 isDebug() 控制，生产环境不会执行
          console.debug(`[response] ${statusCode} ${fullUrl}`, res.data)
        }

        const body = res.data as ApiResult<T> | undefined

        /**
         * 先看信封、再看 HTTP 状态，顺序不能反。
         *
         * <p>后端的错误码与 HTTP 状态码是**一致**的（401 就是 401），
         * 而且失败时同样返回信封：`{code:404, msg:"课程不存在或已下架"}`。
         * 如果先按"非 2xx = 失败"处理，就只剩一个状态码可用 ——
         * 那句**写给用户看的中文 msg 被丢掉**，页面只能提示"请求失败（404）"。
         * 所以这里以信封为准，只在"没有信封"（例如网关/代理返回的 HTML 错误页）时
         * 才退回到按 HTTP 状态提示。
         */
        if (body !== null && body !== undefined && typeof body.code === 'number') {
          if (body.code !== 200 && body.code !== 0) {
            reject(buildFailure(statusCode, body.code, body.msg || '请求失败', toast))
            return
          }
          resolve(body.data)
          return
        }

        // 没有信封：说明请求根本没走到业务代码（反代 502、域名写错返回 HTML 等）
        if (statusCode < 200 || statusCode >= 300) {
          reject(buildFailure(statusCode, statusCode, `请求失败（HTTP ${statusCode}）`, toast))
          return
        }

        if (body === undefined || body === null) {
          reject(buildFailure(statusCode, 0, '服务端返回空响应', toast))
          return
        }

        // 有些接口直接返回裸数据（例如登录返回 token 字符串），这种情况直接透传
        resolve(body as unknown as T)
      },
      fail: (err) => {
        const message = err?.errMsg?.includes('timeout')
          ? '请求超时，请检查网络'
          : '网络异常，请稍后重试'
        if (isDebug()) {
          console.error('[request] fail', fullUrl, err)
        }
        if (toast) {
          uni.showToast({ title: message, icon: 'none' })
        }
        reject(new ApiError(-1, message))
      },
    })
  })
}

/** 语法糖：GET */
export function get<T = unknown>(url: string, params?: RequestOptions['params'], options?: RequestOptions): Promise<T> {
  return request<T>(url, { ...options, method: 'GET', params })
}

/** 语法糖：POST */
export function post<T = unknown>(url: string, data?: unknown, options?: RequestOptions): Promise<T> {
  return request<T>(url, { ...options, method: 'POST', data })
}

/** 语法糖：PUT */
export function put<T = unknown>(url: string, data?: unknown, options?: RequestOptions): Promise<T> {
  return request<T>(url, { ...options, method: 'PUT', data })
}

/** 语法糖：DELETE */
export function del<T = unknown>(url: string, params?: RequestOptions['params'], options?: RequestOptions): Promise<T> {
  return request<T>(url, { ...options, method: 'DELETE', params })
}
