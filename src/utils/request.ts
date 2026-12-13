/**
 * 请求封装（基于 `uni.request`）。
 *
 * <p>与门户/后台的 `utils/request.ts` 职责一致：统一基地址、带 token、统一错误提示、
 * 401 自动续期/登出。差异是这里用 `uni.request` 而不是 axios —— 小程序没有 XHR/fetch，
 * 所有网络请求都要走 uni 的封装。
 *
 * <h3>几个刻意的设计</h3>
 * <ol>
 *   <li><b>不吞异常</b>：失败处理只负责"提示 + 整理错误"，错误仍然要走到 `reject`，
 *       调用方能 catch。只提示不抛会导致页面拿到 undefined 继续渲染，
 *       问题被推到很后面才暴露。</li>
 *   <li><b>401 只处理一次（单飞）</b>：并发请求同时 401 时，只触发**一次**刷新；
 *       刷新失败才清 token 跳登录，且同样只跳一次。见 {@link handleUnauthorized}
 *       与 {@link refreshOnce}。</li>
 *   <li><b>业务码与 HTTP 码分开看</b>：后端统一响应体是 `{ code, msg, data, requestId }`，
 *       HTTP 200 也可能是业务失败，所以两者都要判断；两者不一致时**以信封为准**
 *       （这样才能把后端那句给用户看的 `msg` 带出来）。</li>
 *   <li><b>Promise 一定要 settle</b>：失败路径用 `reject()`，**绝不在
 *       `uni.request` 的 success 回调里 throw** —— 那个回调是宿主调的，
 *       抛出去不会 reject 外层 Promise，调用方的 `catch`/`finally` 永不执行，
 *       页面会停在"加载中"且不报错。见 {@link finish} 的注释。</li>
 * </ol>
 *
 * <h3>token 续期模型（与后端约定，改之前先读完）</h3>
 * 后端签发的是一对令牌：**30 分钟的访问令牌** + **30 天的一次性 refresh token**。
 * 访问令牌过期 → 401 → 这里用 refresh token 换新的一对 → **重放原请求**。
 *
 * ⚠️ **刷新必须单飞，这不是优化而是正确性要求。**
 * 后端的 refresh token 是**一次性**的，并且带**重放检测**：同一个 refresh token
 * 用第二次，后端会判定"凭证可能已泄露"，直接**吊销整条会话链**（用户被强制下线）。
 * 所以如果并发的 4 个请求各自去刷新，结果必然是 1 个成功 + 3 个被判重放 →
 * 全链吊销 → 用户莫名其妙地被踢出去。
 * 这里用 `refreshPromise` 把并发 401 收敛成**一次**刷新调用，
 * 所有等待者共享同一个 Promise，拿到新 token 后各自重放自己的原请求。
 */

import { AUTH_API_PREFIX } from '@/api/prefix'
import { getApiHost, isDebug } from '@/config/env'
import { previewAssistantRequest } from '@/preview/assistant'
import { isLocalH5Preview } from '@/preview/mode'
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
  /** 可选取消状态。取消后也会阻止 401 刷新后的重发。 */
  cancellation?: { readonly aborted: boolean, abortRequest?: () => void }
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

/** 并发 401 只处理一次：标记位在跳转后复位，避免"跳转被用户取消后永远不再处理 401" */
let handlingUnauthorized = false

/**
 * 刷新单飞用的共享 Promise（见文件头的"刷新必须单飞"）。
 * `null` = 当前没有进行中的刷新。
 */
let refreshPromise: Promise<RefreshOutcome> | null = null

/** 刷新结果：成功 / 凭证已失效（要重新登录）/ 暂时失败（网络或限流，**不要**登出） */
type RefreshOutcome = 'ok' | 'invalid' | 'transient'

/** 刷新接口的响应形状（与后端 `RefreshResult` 一致） */
interface RefreshResponse {
  token: string
  expiresIn: number
  refreshToken: string
  refreshExpiresIn: number
}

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

/** 失败分类：三种错误对应的客户端动作完全不同，所以必须先分类再处理 */
type FailureKind = 'unauthorized' | 'rateLimited' | 'other'

interface Failure {
  kind: FailureKind
  statusCode: number
  code: number
  message: string
  /** 429 时后端给的 `Retry-After`（秒）；拿不到为 null */
  retryAfter: number | null
}

/** 从响应头里取 `Retry-After`（大小写都要试：小程序与 H5 的大小写规范化行为不一致） */
function readRetryAfter(header: Record<string, unknown> | undefined): number | null {
  if (!header) {
    return null
  }
  const raw = header['Retry-After'] ?? header['retry-after']
  const seconds = Number(raw)
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : null
}

function classify(statusCode: number, businessCode: number, message: string, retryAfter: number | null): Failure {
  // 401/429 都以**信封**为准，同时兼容"没有信封、只有状态码"的情况
  if (businessCode === 401 || statusCode === 401) {
    return { kind: 'unauthorized', statusCode, code: 401, message, retryAfter }
  }
  if (businessCode === 429 || statusCode === 429) {
    return { kind: 'rateLimited', statusCode, code: 429, message, retryAfter }
  }
  return { kind: 'other', statusCode, code: businessCode, message, retryAfter }
}

/**
 * 并发 401 的统一收尾：清 token + 提示 + 跳登录（**只做一次**）。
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
function handleUnauthorized(message = '登录已过期'): ApiError {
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
  return new ApiError(401, message)
}

/**
 * 429 的收尾：给一句**用户看得懂**的话，并且**不自动重试**。
 *
 * <p>为什么不做退避重试：调用方（页面）往往在 `onLoad` 里发请求，
 * 自动重试会让"限流"变成"延迟更久的限流"，而用户此时最需要的是
 * "知道发生了什么 + 什么时候可以再试"。后端已经把秒数放在 `Retry-After` 里了，
 * 直接用它，不要自己编一个数字。
 */
function handleRateLimited(failure: Failure, toast: boolean): ApiError {
  const fallback = failure.retryAfter ? `操作过于频繁，请 ${failure.retryAfter} 秒后再试` : '操作过于频繁，请稍后再试'
  const message = failure.message || fallback
  if (toast) {
    uni.showToast({ title: message, icon: 'none', duration: 2500 })
  }
  return new ApiError(429, message)
}

/**
 * 真正发起一次刷新（**不**做单飞，调用方一律走 {@link refreshOnce}）。
 *
 * <p>三种结果的区分很关键：
 * <ul>
 *   <li>`ok`：拿到新的一对令牌，已写进 store；</li>
 *   <li>`invalid`：后端明确拒绝（过期 / 重放检测触发）。此时 store 已被
 *       {@link handleUnauthorized} 清空并跳登录 —— 用户**必须**重新登录；</li>
 *   <li>`transient`：网络异常 / 429 / 5xx。**绝不能**当成登录失效：
 *       地铁里断一下网就把用户踢回登录页，是比"多等一会儿"糟糕得多的体验。
 *       这时保留登录态，把原始失败如实抛回去。</li>
 * </ul>
 */
async function doRefresh(): Promise<RefreshOutcome> {
  const userStore = useUserStore()
  const presented = userStore.refreshToken
  if (!presented) {
    // 没有 refresh token（老版本存下来的登录态、或登录时服务端没能签发）：
    // 按"刷新不了"处理，走原来的"清 token 跳登录"
    return 'invalid'
  }

  try {
    const result = await send<RefreshResponse>(
      `${AUTH_API_PREFIX}/refresh`,
      { method: 'POST', data: { refreshToken: presented }, auth: false, toast: false },
      true,
    )
    /**
     * ⚠️ 只在 refresh token **仍然是我们发出去的那一个**时才写回。
     * 刷新期间用户可能已经手动重新登录（换了一条会话链），
     * 这时旧响应里的新令牌属于**上一条链**，写进去会把新登录态顶掉。
     */
    if (userStore.refreshToken === presented) {
      userStore.setTokens(result.token, result.refreshToken, result.expiresIn, result.refreshExpiresIn)
      return 'ok'
    }
    return 'transient'
  }
  catch (e) {
    if (e instanceof ApiError && e.code === 401) {
      // handleUnauthorized 已经在里面做完了（清 token + 提示 + 跳转）
      return 'invalid'
    }
    if (isDebug()) {
      // eslint-disable-next-line no-console -- 受 isDebug() 控制，生产环境不会执行
      console.debug('[request] 刷新失败（按暂时性失败处理，保留登录态）', e)
    }
    return 'transient'
  }
}

/**
 * **单飞**的刷新入口：同一时刻只允许一次刷新在飞。
 *
 * <p>并发 401 的 N 个请求都会 await 同一个 Promise，因此：
 *   · 后端只会收到**一次**刷新请求 → 不会互相作废、不会误触发重放检测；
 *   · 刷新成功后 N 个请求各自重放，全部恢复正常。
 */
function refreshOnce(): Promise<RefreshOutcome> {
  if (!refreshPromise) {
    refreshPromise = doRefresh().finally(() => {
      // 复位放在 finally：无论成功、失败、抛错，下一次 401 都能再发起刷新
      refreshPromise = null
    })
  }
  return refreshPromise
}

/** 该请求能不能走"刷新后重放"这条路 */
function canRefresh(url: string, options: RequestOptions): boolean {
  // 刷新接口自己不能被刷新（否则 401 会递归）
  if (url.startsWith(`${AUTH_API_PREFIX}/refresh`)) {
    return false
  }
  // 登录接口本来就 auth:false，这里再挡一次是为了防止将来有人给它们加 auth
  if (url.startsWith(`${AUTH_API_PREFIX}/wx-login`) || url.startsWith(`${AUTH_API_PREFIX}/phone-login`)) {
    return false
  }
  return options.auth !== false
}

/**
 * 发起请求（内部实现）。`replayed` 标记"这是刷新之后的重放"，
 * 用来保证**最多重放一次** —— 否则服务端一直 401 时这里会变成死循环。
 *
 * @returns 业务数据（已从统一响应体里取出 `data`）
 */
function send<T>(url: string, options: RequestOptions, replayed: boolean): Promise<T> {
  const { method = 'GET', params, data, auth = true, toast = true, timeout = 15000, cancellation } = options
  if (cancellation?.aborted)
    return Promise.reject(new ApiError(-1, '请求已取消'))

  const header: Record<string, string> = {
    'Content-Type': 'application/json',
  }

  if (auth) {
    const userStore = useUserStore()
    // 客户端已知会话过期：直接清态跳登录，省掉一次注定 401 的往返。
    // （Storage 信封也会在过期后读不到，这里覆盖"应用一直开着跨过过期点"的情况。）
    if (userStore.isSessionExpired()) {
      return Promise.reject(handleUnauthorized())
    }
    if (userStore.token) {
      header.Authorization = userStore.token
    }
  }

  const fullUrl = `${getApiHost()}${url}${buildQuery(params)}`

  if (isDebug()) {
    // eslint-disable-next-line no-console -- 调试日志受 isDebug() 控制，生产环境不会执行
    console.debug(`[request] ${method} ${fullUrl}`, data ?? '')
  }

  return new Promise<T>((resolve, reject) => {
    let task: UniApp.RequestTask | undefined
    const abort = () => task?.abort()
    if (cancellation)
      cancellation.abortRequest = abort
    task = uni.request({
      url: fullUrl,
      method,
      data: data as string | object | ArrayBuffer | undefined,
      header,
      timeout,
      success: (res) => {
        if (cancellation?.aborted) {
          reject(new ApiError(-1, '请求已取消'))
          return
        }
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
            const failure = classify(statusCode, body.code, body.msg || '请求失败', readRetryAfter(res.header))
            finish(failure, resolve, reject, () => send<T>(url, options, true), url, options, replayed)
            return
          }
          resolve(body.data)
          return
        }

        // 没有信封：说明请求根本没走到业务代码（反代 502、域名写错返回 HTML 等）
        if (statusCode < 200 || statusCode >= 300) {
          const failure = classify(statusCode, statusCode, `请求失败（HTTP ${statusCode}）`, readRetryAfter(res.header))
          finish(failure, resolve, reject, () => send<T>(url, options, true), url, options, replayed)
          return
        }

        if (body === undefined || body === null) {
          reject(new ApiError(0, '服务端返回空响应'))
          return
        }

        // 有些接口直接返回裸数据（例如登录返回 token 字符串），这种情况直接透传
        resolve(body as unknown as T)
      },
      fail: (err) => {
        if (cancellation?.aborted) {
          reject(new ApiError(-1, '请求已取消'))
          return
        }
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
      complete: () => {
        if (cancellation?.abortRequest === abort)
          cancellation.abortRequest = undefined
      },
    })
  })
}

/**
 * 失败出口：把"分类 + 该做什么"集中在一处。
 *
 * <p>正常的失败路径只有三种动作：401 去刷新（然后重放）、429 提示但不重试、
 * 其它按原样 reject。写成一个小函数是为了让上面那个已经很长的 success 回调
 * 保持可读 —— 那些 Promise 语义（一定 settle）的约束都在这里体现。
 */
function finish<T>(
  failure: Failure,
  resolve: (value: T | PromiseLike<T>) => void,
  reject: (reason: ApiError) => void,
  replay: () => Promise<T>,
  url: string,
  options: RequestOptions,
  replayed: boolean,
): void {
  const toast = options.toast !== false

  if (failure.kind === 'unauthorized') {
    /**
     * 401 的两条路：
     *   A. 还能刷新（有 refreshToken、不是刷新接口本身、本次还没重放过）
     *      → 单飞刷新 → 成功就**重放原请求**（用户完全无感）；
     *   B. 否则 → 清 token + 跳登录（老行为，一个字没变）。
     */
    if (!replayed && canRefresh(url, options) && useUserStore().refreshToken !== '') {
      refreshOnce()
        .then((outcome) => {
          if (outcome === 'ok') {
            // 重放用的是**新** token：send 每次都重新从 store 取 token
            resolve(replay())
            return
          }
          if (outcome === 'invalid') {
            // store 已被清空、跳转已发起（只发一次），这里不再重复提示
            reject(new ApiError(401, '登录已过期'))
            return
          }
          // transient：网络/限流导致的刷新失败，**不登出**，如实把失败交回去
          if (toast) {
            uni.showToast({ title: '网络异常，请稍后重试', icon: 'none' })
          }
          reject(new ApiError(failure.code, '登录态校验失败，请稍后重试'))
        })
        .catch(() => {
          reject(new ApiError(failure.code, failure.message))
        })
      return
    }

    reject(handleUnauthorized('登录已过期'))
    return
  }

  if (failure.kind === 'rateLimited') {
    reject(handleRateLimited(failure, toast))
    return
  }

  if (toast) {
    uni.showToast({ title: failure.message, icon: 'none', duration: 2000 })
  }
  reject(new ApiError(failure.code, failure.message))
}

/**
 * 主动确保登录态可用 —— 供**另一条**请求链路（`api/pay.ts` 的 uni-network 实例）
 * 复用**同一套**单飞刷新。
 *
 * <p>为什么必须复用它、而不是让支付链路自己写一个"401 就刷新"：
 * refresh token 是一次性的且后端带重放检测。两条链路各自刷新 = 两个并发刷新
 * 用同一个 token = 一个成功、一个被判重放 → **整条会话链吊销**，
 * 用户在下单过程中被踢下线。单飞必须全局唯一。
 *
 * @returns 是否拿到了可用的新令牌（`false` 包含"没有 refresh token"与"暂时性失败"两种情况）
 */
export async function ensureFreshSession(): Promise<boolean> {
  if (useUserStore().refreshToken === '') {
    return false
  }
  return (await refreshOnce()) === 'ok'
}

/**
 * 发起请求。
 *
 * @returns 业务数据（已从统一响应体里取出 `data`）
 */
export function request<T = unknown>(url: string, options: RequestOptions = {}): Promise<T> {
  if (isLocalH5Preview && url.startsWith('/api/aigc/'))
    return previewAssistantRequest(url, options) as Promise<T>
  return send<T>(url, options, false)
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
