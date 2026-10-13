/**
 * 支付接口（小程序端）—— 已接小程序自己的后端（Elysia）。
 *
 * <h3>这一层用 `@uni-helper/uni-network` 而不是 `uni.request`</h3>
 * `@uni-helper/uni-network` 是 uni-app 生态里 axios 风格的 HTTP 客户端
 * （拦截器、实例、`UnError` 等概念与 axios 一一对应），
 * 支付链路要处理"下单 → 调起支付 → 查状态"多次请求，用实例 + 拦截器比逐次手写
 * `uni.request` 的 success/fail 回调更清楚。
 *
 * <p>它仍然跑在 `uni.request` 之上，所以小程序端的域名白名单、https 等限制不变。</p>
 *
 * <h3>⚠️ 三个与老实现的关键差异</h3>
 * <ol>
 *   <li><b>预下单只传 `orderId`</b>。老实现要传 `bizOrderNo / bizUserId / amount /
 *       orderInfo / openId` 一大堆（Java 侧 `tj-pay` 的形状）。这边的后端从
 *       **token 认出用户**、从**数据库算出金额**、从**账号表取 openid** ——
 *       前端能少传一个字段，就少一个能被篡改/传错的字段。金额尤其不能由前端给。</li>
 *   <li><b>返回的是嵌套结构</b>：`{ orderId, payOrderNo, amount, payParams: {...} }`，
 *       交给 `uni.requestPayment` 的是里面的 `payParams`。</li>
 *   <li><b>`package` 字段直接用服务端的</b>。它已经是 `prepay_id=xxx` 的完整值
 *       （V2 统一下单的约定）。老实现自己拼 `prepay_id=${prepayId}`，
 *       一旦服务端改成别的形式就会静默拼错。</li>
 * </ol>
 *
 * <p><b>关于 openid</b>：小程序支付必须要 openid，但**不需要前端传** ——
 * 手机号登录的账号没有 openid，后端会在预下单时给出明确提示
 * （不是 500，也不是"支付失败"）。页面把这个 msg 原样展示即可。
 */

import un from '@uni-helper/uni-network'

import { getApiHost, isDebug } from '@/config/env'
import { useUserStore } from '@/stores/user'
import { ensureFreshSession } from '@/utils/request'
import { isWeixinMiniProgram } from './auth'
import { PAY_API_PREFIX } from './prefix'

/**
 * 后端统一响应信封（与 `utils/request.ts` 里的 `ApiResult` 同形）。
 * 这里单独声明一份而不是 import：那个文件是 `uni.request` 那条链路的，
 * 两条链路的解包各写一份、互不牵连，避免"改一个影响另一个"。
 */
interface ApiEnvelope<T> {
  code: number
  msg: string
  data: T | null
  requestId?: string
}

/**
 * 支付专用实例。
 *
 * <p>不复用 `utils/request.ts` 里的 `uni.request` 封装：那一层是给普通业务接口用的，
 * 而支付有额外的关注点（金额单位、错误文案要更明确、超时更长）。两者并存，
 * 互不影响 —— 这样也不会因为改造支付而碰到其它接口的行为。
 *
 * <h3>⚠️ 配置项是 `baseUrl`，不是 axios 那样的 `baseURL`</h3>
 * 这是实测确认的（`uni-network@0.23.x` 的类型声明里就是 `baseUrl?: string`，
 * 而元数据里读的是 `config.baseUrl`）。写成大写的 `baseURL` **不会报任何错**，
 * 它只会安静地待在 `defaults` 里没人读，最终 `uni.request` 收到一个**相对地址**
 * （`/api/pay/prepay`）—— 在小程序里表现为 request:fail。
 * 原代码写的正是 `baseURL`，也就是说支付链路此前一条都发不出去，
 * 只是从来没有真实调用过所以没被发现。
 *
 * <p>⚠️ `validateStatus` 恒真（**与 axios 默认行为相反**，这里是有意的）：
 * 后端把业务错误也放在信封里（`{code:503, msg:"服务端未配置微信支付凭据…"}`）
 * 并用**对应的 HTTP 状态码**返回。如果按默认行为"非 2xx 就 reject"，
 * 拿到的 `UnError` 里只剩一个状态码，那条**写给用户看的中文 msg 就丢了**。
 * 所以这里让所有响应都走 resolve，由 {@link unwrapPay} 统一读信封 ——
 * 失败路径只有一条，不会出现"有的错误有文案、有的没有"。
 * （{@link callPay} 里另有一层兜底：即使实例配置没生效，也能从错误对象上取回信封。）
 */
const payClient = un.create({
  baseUrl: getApiHost(),
  timeout: 20000,
  validateStatus: () => true,
})

// 与全局请求层一致：自动带 token
payClient.interceptors.request.use((config) => {
  const { token } = useUserStore()
  config.headers = config.headers ?? {}
  /**
   * 显式声明 JSON。
   *
   * <p>`uni.request` 各端的默认头本来就是 `application/json`，所以不写也能跑；
   * 但 `uni-network` 是跑在它之上的另一层，中间任何一环改了默认头，
   * 表现都是**服务端解析不出 body**（报"参数校验失败：xxx 是 undefined"），
   * 而不是一个看得懂的错误。这类"依赖宿主默认值"的隐式约定不值得省这一行。
   */
  config.headers['Content-Type'] = 'application/json'
  if (token) {
    config.headers.Authorization = token
  }
  if (isDebug()) {
    // eslint-disable-next-line no-console -- 受 isDebug() 控制，生产不执行
    console.debug(`[pay] ${config.method} ${config.url}`, config.data ?? '')
  }
  return config
})

/** 拆信封：成功取 `data`，失败把后端的 `msg` 抛出去（页面直接展示它） */
function unwrapPay<T>(body: unknown, action: string): T {
  const envelope = body as ApiEnvelope<T> | undefined | null
  if (!envelope || typeof envelope.code !== 'number') {
    throw new PayApiError(0, `${action}失败：服务端返回格式不符预期`)
  }
  if (envelope.code !== 200) {
    // 后端的 msg 已经写成可读的一句话（如"服务端未配置微信支付凭据：缺 WXPAY_API_KEY"）
    throw new PayApiError(envelope.code, envelope.msg || `${action}失败（${envelope.code}）`)
  }
  return envelope.data as T
}

/**
 * 支付链路的业务异常。
 *
 * <p>带 `code` 是为了让上层能区分"**没登录/登录过期**（401）"与其它业务失败 ——
 * 前者可以刷新令牌后重试，后者重试没有意义。用裸 `Error` 的话，
 * 调用方只能去正则匹配中文文案来判断，那是必然会腐烂的写法。
 * `message` 仍然是后端那句给用户看的话，页面照旧直接展示。
 */
export class PayApiError extends Error {
  readonly code: number

  constructor(code: number, message: string) {
    super(message)
    this.name = 'PayApiError'
    this.code = code
  }
}

/**
 * 统一的调用包装：把"传输失败"与"业务失败"分开，并且都不丢信息。
 *
 * <h3>⚠️ 两个必须分开的东西（实测踩出来的）</h3>
 * <ol>
 *   <li><b>传输失败</b>（超时/断网）= `uni-network` reject 且**没有响应体**。
 *       这时才该说"网络异常"。</li>
 *   <li><b>业务失败</b>（503 未配置凭据、403 不是你的订单…）= 后端回了响应，
 *       只是 `code != 200`。这时必须把后端那句中文 `msg` 带出去。</li>
 * </ol>
 * 关键点有两个：
 * <ul>
 *   <li>`unwrapPay`（会抛业务错误）**必须放在 try 之外**。放进去的话，
 *       它自己抛的"业务失败"会被下面的 catch 当成"网络失败"接住，
 *       用户看到的就是一句毫无信息量的"网络异常，请稍后重试"——
 *       真正的"服务端未配置微信支付凭据（缺 WXPAY_API_KEY）"被吃掉了。</li>
 *   <li>`validateStatus: () => true` 让非 2xx 也走 resolve；但**不能只依赖它**
 *       （实例配置的合并行为不保证），所以这里再从 `error.response.data`
 *       兜一次信封 —— 两条路取到的是同一个信封，解包逻辑只有 `unwrapPay` 一份。</li>
 * </ul>
 */
async function attemptPay<T>(action: string, run: () => Promise<{ data?: unknown }>): Promise<T> {
  let res: { data?: unknown } | undefined
  let failure: unknown
  try {
    res = await run()
  }
  catch (e) {
    failure = e
  }

  if (failure !== undefined) {
    const body = (failure as { response?: { data?: unknown } })?.response?.data
    if (body === undefined || body === null) {
      // 真的没拿到响应：这才是网络问题
      const msg = failure instanceof Error ? failure.message : ''
      throw new Error(msg.includes('timeout') ? `${action}超时，请检查网络后重试` : '网络异常，请稍后重试')
    }
    return unwrapPay<T>(body, action)
  }

  return unwrapPay<T>(res?.data, action)
}

/**
 * 支付链路入口：**401 时刷新一次令牌并重试一次**。
 *
 * <h3>为什么支付这条链路也要接刷新（而不是只让 `utils/request.ts` 管）</h3>
 * 访问令牌的 TTL 是 30 分钟。用户在课程页停留久了再点"立即购买"，
 * 预下单很可能正好撞上访问令牌过期 —— 不接刷新的表现是
 * 弹一句"请先登录后再操作"，而用户**明明登录着**，这是最让人困惑的一类提示。
 *
 * <h3>⚠️ 复用的是 `utils/request.ts` 的**单飞**，不是新写一套</h3>
 * refresh token 一次性 + 后端带重放检测：两条链路各刷各的，
 * 就是两个并发刷新用同一个 token → 一个成功、一个被判重放 →
 * **整条会话链吊销**，用户在下单中途被踢下线。所以这里只能调
 * {@link ensureFreshSession}（全局唯一的单飞入口）。
 *
 * <p>刷新失败（凭证真过期 / 网络问题）时**不吞错**：把原始 401 的 msg 抛出去，
 * 让页面照常提示。重试只做一次，避免在服务端持续 401 时变成循环。
 */
async function callPay<T>(action: string, run: () => Promise<{ data?: unknown }>): Promise<T> {
  try {
    return await attemptPay<T>(action, run)
  }
  catch (e) {
    if (!(e instanceof PayApiError) || e.code !== 401) {
      throw e
    }
    if (!(await ensureFreshSession())) {
      throw e
    }
    if (isDebug()) {
      // eslint-disable-next-line no-console -- 受 isDebug() 控制，生产不执行
      console.debug(`[pay] ${action}遇到 401，已刷新令牌并重试一次`)
    }
    return attemptPay<T>(action, run)
  }
}

/** 小程序调起支付所需参数（对应后端 `MiniAppPayParams`，直接交给 `uni.requestPayment`） */
export interface MiniAppPayParams {
  /** 时间戳（**字符串**，见 `requestPayment` 的注释） */
  timeStamp: string
  nonceStr: string
  /** 形如 `prepay_id=wx...`，服务端拼好的整串，不要再自己拼 */
  package: string
  signType: string
  paySign: string
}

/** 预下单结果（对应后端 `PrepayResult`） */
export interface PrepayResult {
  /** 业务订单号（`tj_trade.order.id`） */
  orderId: string
  /** 支付单号（`out_trade_no`），排查时用 */
  payOrderNo: string
  /** 应付金额，单位**分**（后端按数据库算，不是前端传的） */
  amount: number
  payParams: MiniAppPayParams
}

/**
 * 申请小程序支付（预下单）。
 * 接口：`POST /api/pay/prepay` 🔒
 *
 * <p>成功返回二次签名后的参数，直接交给 {@link requestPayment}。
 *
 * <p>常见错误（都由后端给出可读 `msg`）：
 * <ul>
 *   <li>**503** 服务端未配置支付凭据（`msg` 会列出缺哪几个环境变量）——
 *       这类错误**重试无用**，要提示用户联系管理员；</li>
 *   <li>订单不是待支付 / 不是自己的 → 400 / 403 / 404；</li>
 *   <li>账号没有 openid（手机号登录）→ 明确提示。</li>
 * </ul>
 */
export function applyMiniAppPay(orderId: string): Promise<PrepayResult> {
  return callPay<PrepayResult>('发起支付', () =>
    payClient.post<unknown>(`${PAY_API_PREFIX}/prepay`, { orderId }))
}

/**
 * 调起微信支付面板。
 *
 * <p>⚠️ 三个平台差异（写错会直接调不起支付）：
 * <ol>
 *   <li>`uni.requestPayment` 在小程序端用 `provider: 'wxpay'` + 那 5 个参数；
 *       H5 端不存在这个能力，必须显式拒绝并给出可读提示；</li>
 *   <li>`timeStamp` 必须是**字符串**（微信的签名校验按字符串拼串，
 *       传数字在某些宿主里会被转成 `1.7e+9` 之类，导致签名不匹配）；</li>
 *   <li>用户主动取消支付时 `errMsg` 是 `requestPayment:fail cancel`，
 *       这**不是**错误，必须与真正的失败区分开 —— 否则用户取消也会弹"支付失败"。</li>
 * </ol>
 */
export function requestPayment(params: MiniAppPayParams): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    // 运行时判断而不是条件编译：`#ifdef` 分支里的 return 会让 build 报"不可达代码"警告
    if (!isWeixinMiniProgram()) {
      reject(new Error('当前环境不支持微信支付，请在微信小程序中完成支付'))
      return
    }

    uni.requestPayment({
      provider: 'wxpay',
      timeStamp: String(params.timeStamp),
      nonceStr: params.nonceStr,
      // 服务端给的就是 `prepay_id=xxx` 整串（V2 统一下单的约定），直接用
      package: params.package,
      signType: params.signType as 'MD5' | 'HMAC-SHA256' | 'RSA',
      paySign: params.paySign,
      success: () => resolve(),
      fail: (err) => {
        const msg = err?.errMsg ?? ''
        if (msg.includes('cancel')) {
          // 用户主动取消：交给调用方决定怎么提示，这里用特定文案标记
          reject(new Error('已取消支付'))
          return
        }
        reject(new Error('支付失败，请重试'))
      },
    })
  })
}

/** 支付状态（对应后端 `queryPayStatus` 的返回） */
export interface PayStatusResult {
  orderId: string
  /** 业务订单状态（1 待支付 / 2 已支付 / 3 已关闭 / 4 已完成 / 5 已报名 / 6 退款中） */
  orderStatus: number
  payOrderNo: string | null
  /** 支付单自己的状态；还没建支付单时为 null */
  payStatus: number | null
  paySuccessTime: string | null
}

/**
 * 查询支付结果。
 * 接口：`GET /api/pay/status?orderId=…` 🔒
 *
 * <p>⚠️ 支付面板回调成功**不等于**钱已到账 —— 微信是异步通知，
 * 所以支付后应以本接口（或后端回调后的订单状态）为准：
 * **看 `orderStatus === 2`（或已报名 5）**，不要去读 `payStatus` 的枚举值
 * （那是支付渠道自己的状态码，语义与订单状态不是一套）。
 */
export function queryPayResult(orderId: string): Promise<PayStatusResult> {
  return callPay<PayStatusResult>('查询支付结果', () =>
    payClient.get<unknown>(`${PAY_API_PREFIX}/status`, { params: { orderId } }))
}
