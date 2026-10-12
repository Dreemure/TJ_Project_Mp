import type { UnConfig } from '@uni-helper/uni-network'

import type { ApiResponse } from '@/api/types'
/**
 * 请求封装（小程序端）。
 *
 * 迁移自用户端 `TJ_Project_Protal/src/utils/request.ts`（axios），语义**逐条对齐**：
 *   - 响应拦截器返回**整个** `{ code, msg, data }`，页面取数据用 `.data` 或 `unwrapData`；
 *   - 业务成功码 200；401 → 先尝试刷新令牌，失败再引导登录；
 *   - `Authorization` 传**裸 token**（网关接受裸 token 或 `Bearer xxx`）；
 *   - token 过期时用 HttpOnly 之外的刷新接口：小程序没有 Cookie，
 *     后端刷新接口依赖 Cookie，所以在小程序里刷新**通常不可用** ——
 *     这里保留调用并在失败时直接引导重新登录（不是"少做功能"，是平台限制）。
 *
 * 为什么用 `@uni-helper/uni-network` 而不是裸 `uni.request`：
 *   它是项目已引入的库，API 与 axios 同构（拦截器 / 实例 / Promise），
 *   这样用户端那 11 个 `@/api/*.ts`（已按后端 DTO 对齐）可以**原样复用**，不需要第二套写法。
 */
import { un } from '@uni-helper/uni-network'
import { AUTH_API_PREFIX } from '@/api/prefix'
import { TOKEN_NAME, USER_KEY } from '@/config/global'
import proxy from '@/config/proxy'

type ProxyEnv = keyof typeof proxy
const env = (import.meta.env.MODE || 'development') as ProxyEnv
const host = proxy[env]?.host ?? proxy.development.host

/** 统一提示：小程序没有 DOM，用 `uni.showToast` 代替用户端的 PrimeVue toast */
function toast(message: string): void {
  uni.showToast({ title: message, icon: 'none', duration: 2500 })
}

/** 引导登录（`uni.reLaunch` 而不是 navigateTo：清掉页面栈，避免返回键又回到需要登录的页面） */
function goLogin(): void {
  const pages = getCurrentPages()
  const current = pages[pages.length - 1]
  const redirect = current ? `/${current.route}` : ''
  uni.reLaunch({
    url: redirect ? `/pages/login/index?redirect=${encodeURIComponent(redirect)}` : '/pages/login/index',
  })
}

/** 登录超时提示只弹一次，避免并发请求弹一堆 */
let isLogin = true

const instance = un.create({
  baseURL: host,
  timeout: 8000,
})

instance.interceptors.request.use((config) => {
  const token = uni.getStorageSync(TOKEN_NAME)
  config.headers = config.headers ?? {}
  config.headers['Content-Type'] = 'application/json'
  if (token) {
    config.headers.authorization = String(token)
  }
  return config
})

/** 刷新令牌：小程序没有 Cookie，能成功就继续，不能成功就引导登录 */
async function refreshToken(): Promise<boolean> {
  try {
    const resp = await un.get<ApiResponse<string>>(`${host}${AUTH_API_PREFIX}/v2/accounts/refresh`)
    const body = resp as unknown as ApiResponse<string>
    if (body?.code === 200 && body.data) {
      uni.setStorageSync(TOKEN_NAME, body.data)
      return true
    }
  }
  catch {
    // 落到下面的统一失败分支
  }
  uni.removeStorageSync(TOKEN_NAME)
  uni.removeStorageSync(USER_KEY)
  return false
}

instance.interceptors.response.use(
  (response) => {
    const body = response.data as unknown as ApiResponse<unknown> | string
    // 与用户端 axios 拦截器一致：**把响应体本身**作为 Promise 的解析值返回，
    // api 层才能声明 `Promise<ApiResponse<T>>`。
    const payload = response.data as unknown as typeof response
    // 少数接口直接返回字符串（例如登录返回 token 本体），原样透传
    if (typeof body !== 'object' || body === null || typeof body.code !== 'number') {
      return payload
    }

    if (body.code === 200) {
      return payload
    }

    if (body.code === 401) {
      if (isLogin) {
        isLogin = false
        void refreshToken().then((ok) => {
          isLogin = true
          if (ok) {
            toast('登录状态已刷新，请重试')
          }
          else {
            toast('登录已过期，请重新登录')
            goLogin()
          }
        })
      }
      return Promise.reject(new Error(body.msg ?? '登录超时'))
    }

    toast(body.msg ?? `请求失败（错误码：${body.code}）`)
    return Promise.reject(new Error(body.msg ?? `错误码：${body.code}`))
  },
  (error: unknown) => {
    const err = error as { message?: string }
    toast(err?.message ? `网络异常：${err.message}` : '网络异常，请检查后端服务是否已启动')
    return Promise.reject(error)
  },
)

/**
 * 对外暴露的请求实例类型。
 *
 * 为什么要显式声明：用户端 `@/api/*.ts`（已按后端 DTO 对齐，本端**原样复用**）
 * 统一写成 `export const x = (...): Promise<ApiResponse<T>> => request({ url, method, params })`，
 * 即使用 axios 的**可调用实例**形式，并声明返回整个统一响应体。
 * uni-network 的类型把解析值标成 `UnResponse<T>`，直接透传会和那些声明对不上，
 * 所以在边界上做一次显式收敛：运行时返回的就是拦截器里 `return response.data` 的那个响应体。
 */
interface RequestInstance {
  <T = unknown>(config: UnConfig): Promise<ApiResponse<T>>
  get: <T = unknown>(url: string, config?: UnConfig) => Promise<ApiResponse<T>>
  post: <T = unknown>(url: string, data?: unknown, config?: UnConfig) => Promise<ApiResponse<T>>
  put: <T = unknown>(url: string, data?: unknown, config?: UnConfig) => Promise<ApiResponse<T>>
  delete: <T = unknown>(url: string, config?: UnConfig) => Promise<ApiResponse<T>>
}

export type { ApiResponse } from '@/api/types'
export { unwrapData } from '@/api/types'

export default instance as unknown as RequestInstance
