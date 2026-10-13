/**
 * 请求层的**集成检查**：401 → 单飞刷新 → 重放原请求；429 的可理解提示。
 *
 * <p>这是一段"跑起来看结果"的检查，不是单测（为什么不用 vitest，见
 * `test/run-request-check.mjs` 的头部说明：vitest 4 与锁定的 vite 5 不兼容）。
 *
 * <h3>跑法</h3>
 * ```
 * # 1) 服务端（TJ_Project_Mp_Server）要用假微信入口，并把读阈值调小以便测 429
 * $env:WX_MINIAPP_APPID='wx-mock-appid'; $env:WX_MINIAPP_SECRET='mock-secret'
 * $env:WX_CODE2SESSION_URL='http://127.0.0.1:18081/jscode2session'
 * $env:RATE_LIMIT_READ_PER_MINUTE='12'; $env:RATE_LIMIT_LOGIN_PER_MINUTE='30'
 * node dist/index.js
 *
 * # 2) 前端
 * node test/run-request-check.mjs          # 等价于 pnpm run check:request
 * ```
 *
 * ⚠️ 它会**真的登录**，因此在 `tj_user.mp_account` 里留下**一行** mock 账号
 * （`openid = mock-openid-frontend-check`）。本脚本没有数据库连接、也不该有，
 * 所以清理要手工执行一次：
 * ```sql
 * DELETE FROM tj_user.mp_account WHERE openid = 'mock-openid-frontend-check';
 * ```
 *
 * <h3>为什么这些用例必须打真实服务端（而不是 mock 掉 uni.request）</h3>
 * 要验证的性质**跨越两端**："并发 401 只刷新一次"这个约束之所以存在，
 * 是因为后端的 refresh token 是**一次性 + 带重放检测**的 ——
 * 前端只要多刷一次，后端就会判定凭证泄露、吊销整条会话链，用户被强制下线。
 * 用假响应测不出这件事：只有真打服务端（真的轮换、真的重放检测），
 * 才能证明前端的单飞做对了。
 *
 * <p>它同时使用**真实的前端源码**：`utils/request.ts`、`stores/user.ts`、
 * `api/auth.ts` 一个字都没被 mock 掉，只把 `uni.request` 换成了 Node 的 fetch
 * （`request.ts` 只依赖 `uni.request` 这一个宿主能力）。
 */
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { createServer } from 'node:http'
import { createPinia, setActivePinia } from 'pinia'
import { wxLogin } from '@/api/auth'
import { useUserStore } from '@/stores/user'
import { get } from '@/utils/request'

/** 假微信入口的固定端口 —— 必须与服务端启动时的 WX_CODE2SESSION_URL 一致 */
const MOCK_WX_PORT = 18081
const MOCK_OPENID = 'mock-openid-frontend-check'

let passed = 0
let failed = 0

function check(label: string, condition: boolean, detail = ''): boolean {
  if (condition) {
    passed++

    console.warn(`  ✅ ${label}`)
  }
  else {
    failed++

    console.warn(`  ❌ ${label}${detail ? `  <- ${detail}` : ''}`)
  }
  return condition
}

function section(title: string): void {
  console.warn(`\n${'='.repeat(72)}\n${title}\n${'='.repeat(72)}`)
}

function note(message: string): void {
  console.warn(`     ${message}`)
}

interface RecordedCall {
  url: string
  method: string
}

interface UniHarness {
  calls: RecordedCall[]
  toasts: string[]
  navigations: string[]
  countCalls: (suffix: string, method?: string) => number
  reset: () => void
}

interface MockRequestOptions {
  url: string
  method?: string
  data?: unknown
  header?: Record<string, string>
  success?: (res: { statusCode: number, data: unknown, header: Record<string, string> }) => void
  fail?: (err: { errMsg: string }) => void
}

/**
 * 装一个最小的 `uni` 对象：`request` 用 Node 的 fetch 打到真实服务端，
 * 其余（toast / 跳转 / Storage）只做记录。
 */
function installUniMock(): UniHarness {
  const calls: RecordedCall[] = []
  const toasts: string[] = []
  const navigations: string[] = []
  const storage = new Map<string, string>()

  const mock = {
    request(options: MockRequestOptions): void {
      const method = options.method ?? 'GET'
      calls.push({ url: options.url, method })
      const hasBody = options.data !== undefined && options.data !== null && method !== 'GET'
      void fetch(options.url, {
        method,
        headers: options.header,
        body: hasBody ? JSON.stringify(options.data) : undefined,
      })
        .then(async (response) => {
          const text = await response.text()
          let data: unknown = text
          try {
            data = JSON.parse(text)
          }
          catch {
            /* 非 JSON 也照原样交给上层（与真实 uni.request 的行为一致） */
          }
          const header: Record<string, string> = {}
          response.headers.forEach((value, key) => {
            header[key] = value
          })
          options.success?.({ statusCode: response.status, data, header })
        })
        .catch((e: unknown) => {
          options.fail?.({ errMsg: e instanceof Error ? e.message : String(e) })
        })
    },
    showToast: (options: { title?: string }) => {
      toasts.push(options?.title ?? '')
    },
    navigateTo: (options: { url?: string }) => {
      navigations.push(options?.url ?? '')
    },
    setStorageSync: (key: string, value: unknown) => {
      storage.set(key, String(value))
    },
    getStorageSync: (key: string) => storage.get(key) ?? '',
    removeStorageSync: (key: string) => {
      storage.delete(key)
    },
  }

  ;(globalThis as unknown as { uni: unknown }).uni = mock

  return {
    calls,
    toasts,
    navigations,
    countCalls: (suffix, method) =>
      calls.filter((c) => {
        // ⚠️ 必须比 pathname 而不是整串 url：请求层会把查询串拼在 url 上
        // （`/api/course/list?pageSize=1`），用 `endsWith(path)` 会永远匹配不上，
        // 断言就变成"0 == 0"式的假通过（实测踩过）
        const pathname = c.url.split('?')[0] ?? c.url
        return pathname.endsWith(suffix) && (method === undefined || c.method === method)
      }).length,
    reset: () => {
      calls.length = 0
      toasts.length = 0
      navigations.length = 0
    },
  }
}

/** 起假微信 code2session（服务端要靠它才能走通登录） */
function startMockWx(): Promise<Server> {
  const handler = (_req: IncomingMessage, res: ServerResponse): void => {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ openid: MOCK_OPENID, session_key: 'mock-session-key' }))
  }
  const server = createServer(handler)
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(MOCK_WX_PORT, '127.0.0.1', () => resolve(server))
  })
}

/** 把访问令牌改坏：服务端一律回 401，前端**无法**区分"过期"与"被改坏" */
function breakAccessToken(token: string): string {
  return `${token.slice(0, -3)}AAA`
}

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * 等读接口配额恢复（必要时等一个窗口）。
 *
 * <p>为什么需要：本检查会打十几次读接口，而实测部署**故意**把
 * `RATE_LIMIT_READ_PER_MINUTE` 调得很小（不调小就永远测不出 429）。
 * 于是**连续跑第二次**时会撞上上一轮留下的窗口，表现是
 * "关键用例莫名其妙 429 失败" —— 那测的是限流，不是刷新。宁可多等几十秒。
 */
async function waitForReadQuota(maxWaitMs = 75_000): Promise<void> {
  const deadline = Date.now() + maxWaitMs
  for (;;) {
    try {
      await get('/api/course/list', { pageSize: 1 }, { toast: false })
      return
    }
    catch (e) {
      if (e instanceof Error && (e as { code?: number }).code === 429) {
        if (Date.now() > deadline) {
          throw new Error('等待读配额恢复超时：请确认服务端的 RATE_LIMIT_READ_PER_MINUTE 不要设得过小')
        }
        await delay(5000)
        continue
      }
      throw e
    }
  }
}

async function run(): Promise<number> {
  let mockWx: Server
  try {
    mockWx = await startMockWx()
  }
  catch (e) {
    // 端口被占：多半是上一次没退干净，给出可操作的提示而不是一个 EADDRINUSE 堆栈
    check('假微信服务能起来（端口 18081）', false, e instanceof Error ? e.message : String(e))
    return failed
  }

  const uni = installUniMock()
  // pinia 的 store 需要先激活一个实例（小程序里由 main.ts 装好，这里要自己装）
  setActivePinia(createPinia())
  const store = useUserStore()

  try {
    // 前置：服务端必须能被访问到，否则后面所有断言都只是"网络不通"的连带失败
    section('0) 前置：服务端可达 + 假微信登录链路可用')
    {
      let loginOk = false
      try {
        const login = await wxLogin({ code: 'frontend-check-code' })
        loginOk = Boolean(login.token && login.refreshToken)
        store.setTokens(login.token, login.refreshToken)
        note(`登录拿到一对令牌：access ${login.token.slice(0, 12)}… / refresh ${String(login.refreshToken).slice(0, 12)}…`)
      }
      catch (e) {
        note(`登录失败：${e instanceof Error ? e.message : String(e)}`)
      }
      if (!check('微信登录链路可用（服务端配了 WX_MINIAPP_* 且 WX_CODE2SESSION_URL 指向本脚本的假微信）', loginOk)) {
        note('请按本文件头部的"跑法"重启服务端后再跑')
        return failed
      }
      await waitForReadQuota()
    }

    // ==================== 1) 并发 401 → 单飞刷新 ====================
    section('1) 并发 401 只刷新一次，且四个请求全部恢复（不会互相作废）')
    {
      const login = await wxLogin({ code: 'frontend-check-code' })
      store.setTokens(breakAccessToken(login.token), login.refreshToken)
      uni.reset()

      const results = await Promise.all([
        get<{ accountId: string }>('/api/auth/me'),
        get<{ accountId: string }>('/api/auth/me'),
        get<{ accountId: string }>('/api/auth/me'),
        get<{ accountId: string }>('/api/auth/me'),
      ])

      check('四个并发请求全部成功（原请求被重放，用户无感）', results.every(r => Boolean(r?.accountId)), JSON.stringify(results.map(r => r?.accountId)))
      check(
        '刷新**只发生了一次**（并发 401 收敛到同一个 Promise）',
        uni.countCalls('/api/auth/refresh', 'POST') === 1,
        `实际刷新 ${uni.countCalls('/api/auth/refresh', 'POST')} 次`,
      )
      check('refresh token 已被轮换（换成了新的一个）', store.refreshToken !== login.refreshToken)
      check('会话链还活着（没有因为并发刷新触发重放检测被吊销）', store.token !== '')

      const after = await get<{ accountId: string }>('/api/auth/me')
      check('后续请求继续正常（用的就是刷新后的新令牌）', Boolean(after?.accountId))
      check('整个过程没有把用户踢下线（没有"登录已过期"提示）', !uni.toasts.join('|').includes('登录已过期'), uni.toasts.join('|'))
    }

    // ==================== 2) 刷新失败才登出 ====================
    section('2) 刷新失败（凭证真失效）才清 token 并跳登录，且只跳一次')
    {
      const login = await wxLogin({ code: 'frontend-check-code' })
      // refresh token 换成"结构合法但服务端不认识"的值：刷新必然 401
      store.setTokens(breakAccessToken(login.token), `rt.${'A'.repeat(22)}.${'B'.repeat(43)}`)
      uni.reset()

      const settled = await Promise.allSettled([get('/api/auth/me'), get('/api/auth/me')])

      check('两个请求都如实失败（不是静默吞掉）', settled.every(s => s.status === 'rejected'))
      check('并发下依然只刷一次', uni.countCalls('/api/auth/refresh', 'POST') === 1, `实际 ${uni.countCalls('/api/auth/refresh', 'POST')} 次`)
      check('登录态被清空', store.token === '' && store.refreshToken === '')
      const loginToasts = uni.toasts.filter(t => t.includes('登录已过期'))
      check('只提示一次（并发 401 不连弹）', loginToasts.length === 1, `提示 ${loginToasts.length} 次`)
      /**
       * ⚠️ 跳转是在 `setTimeout(..., 800)` 里做的（留时间让 toast 被看到），
       * 所以断言前必须把时间推进过去 —— 否则测的是"还没跳"，而不是"跳了几次"。
       * 实测踩过：不等待时这条永远拿到 0 次，看起来像功能没生效。
       */
      await delay(1000)
      const loginJumps = uni.navigations.filter(u => u.includes('/pages/login/index'))
      check('只跳一次登录页', loginJumps.length === 1, `跳转 ${loginJumps.length} 次`)
    }

    // ==================== 3) transient 失败不登出 ====================
    section('3) 刷新遇到网络异常（transient）时**不**清登录态、**不**跳登录页')
    {
      await waitForReadQuota()
      const login = await wxLogin({ code: 'frontend-check-code' })
      store.setTokens(breakAccessToken(login.token), String(login.refreshToken))
      uni.reset()

      /**
       * 把 `uni.request` 临时改成"刷新请求必然网络失败"：
       * 真实场景是地铁里断网。这时**绝不能**把用户踢回登录页 ——
       * 他只是网络不好，重新连上还能继续用（refresh token 30 天有效）。
       */
      const holder = globalThis as unknown as { uni: { request: (o: MockRequestOptions) => void } }
      const originalRequest = holder.uni.request
      holder.uni.request = (options) => {
        if (options.url.includes('/api/auth/refresh')) {
          options.fail?.({ errMsg: 'request:fail timeout' })
          return
        }
        originalRequest(options)
      }

      const settled = await Promise.allSettled([get('/api/auth/me')])
      holder.uni.request = originalRequest

      check('请求如实失败', settled[0]?.status === 'rejected')
      check('refresh token 仍保留（没有把用户踢下线）', store.refreshToken === login.refreshToken)
      check('没有跳登录页', uni.navigations.length === 0, uni.navigations.join('|'))
    }

    // ==================== 4) 429 ====================
    section('4) 429 限流：可理解的提示、不自动重试、也不清登录态')
    {
      store.clear()
      uni.reset()
      let limited = false
      let attempts = 0
      let message = ''

      // 阈值由服务端配置（实测用的部署是 30/分钟）；这里最多打 60 次，
      // 只要出现一次 429 就够 —— **不硬编码阈值**，避免"改了 .env 用例就红"。
      // 但至少要做 4 次尝试，否则"没自动重试"这条断言会因为样本太小而没有说服力
      // （前面几节的 /api/auth/me 请求已经消耗过读配额，第 1 次就可能 429）。
      for (let i = 0; i < 60 && !(limited && attempts >= 4); i++) {
        attempts++
        try {
          await get('/api/course/list', { pageSize: 1 })
        }
        catch (e) {
          if (e instanceof Error && (e as { code?: number }).code === 429) {
            limited = true
            message = e.message
          }
          else {
            throw e
          }
        }
      }

      check('触发了 429（服务端 RATE_LIMIT_READ_PER_MINUTE 要调小，例如 12）', limited)
      note(`共请求 ${attempts} 次，第 ${attempts} 次被限流：${message}`)
      check('提示语可理解（含"频繁/稍后/秒"）', /频繁|稍后|秒/.test(message), message)
      check('提示语带上了后端给的秒数（来自 Retry-After）', /秒后再试/.test(message), message)
      check('**没有**自动重试（请求次数 == 我们的尝试次数）', uni.countCalls('/api/course/list') === attempts, `实际发请求 ${uni.countCalls('/api/course/list')} 次`)
      check('限流不清登录态、不跳登录页（429 不是登录问题）', uni.navigations.length === 0)
      check('用户看得见提示（toast 里有"频繁/稍后"）', uni.toasts.some(t => /频繁|稍后/.test(t)), uni.toasts.join('|'))
    }

    // 收尾：确认 limit 场景没有把后续用例拖下水（用 429 之外的路径）
    section('汇总')

    console.warn(`  通过：${passed}    失败：${failed}`)
    return failed
  }
  finally {
    // 关掉假微信服务；顺手断开残留的 keep-alive 连接，否则脚本可能被它挂住不退
    mockWx.closeAllConnections?.()
    mockWx.close()
  }
}

export { run }
