/**
 * 支付接口（小程序端）。
 *
 * <h3>这一层用 `@uni-helper/uni-network` 而不是 `uni.request`</h3>
 * `@uni-helper/uni-network` 是 uni-app 生态里 axios 风格的 HTTP 客户端
 * （拦截器、实例、`UnError` 等概念与 axios 一一对应），
 * 支付链路要处理"下单 → 调起支付 → 查状态"多次请求，用实例 + 拦截器比逐次手写
 * `uni.request` 的 success/fail 回调更清楚。项目本来就依赖它，此前没用起来。
 *
 * <p>它仍然跑在 `uni.request` 之上，所以小程序端的域名白名单、https 等限制不变。</p>
 */

import un from '@uni-helper/uni-network'

import { getApiHost, isDebug } from '@/config/env'
import { useUserStore } from '@/stores/user'
import { isWeixinMiniProgram } from './auth'
import { PAY_API_PREFIX } from './prefix'

/** 微信支付渠道编码，与后端 `PayConstants.WX_CHANNEL_CODE` 一致 */
export const WX_PAY_CHANNEL = 'wxPay'

/** 支付方式，与后端 `PayType` 枚举一致 */
export const PAY_TYPE = {
  /** 网页支付 JS */
  JSAPI: 1,
  /** 小程序支付 */
  MINI_APP: 2,
  /** APP 支付 */
  APP: 3,
  /** 扫码支付 */
  NATIVE: 4,
} as const

/**
 * 支付专用实例。
 *
 * <p>不复用 `utils/request.ts` 里的 `uni.request` 封装：那一层是给普通业务接口用的，
 * 而支付有额外的关注点（金额单位、渠道编码、错误文案要更明确）。两者并存，
 * 互不影响 —— 这样也不会因为改造支付而碰到其它接口的行为。
 */
const payClient = un.create({
  baseURL: getApiHost(),
  timeout: 20000,
})

// 与全局请求层一致：自动带 token
payClient.interceptors.request.use((config) => {
  const { token } = useUserStore()
  if (token) {
    config.headers = config.headers ?? {}
    config.headers.Authorization = token
  }
  if (isDebug()) {
    // eslint-disable-next-line no-console -- 受 isDebug() 控制，生产不执行
    console.debug(`[pay] ${config.method} ${config.url}`, config.data ?? '')
  }
  return config
})

/** 小程序调起支付所需参数（与后端 `PrepayResponse` 的小程序字段一一对应） */
export interface MiniAppPayParams {
  prepayId: string
  nonceStr: string
  /** 时间戳（秒） */
  timeStamp: string
  signType: string
  paySign: string
}

/** 申请支付的入参 */
export interface MiniAppPayPayload {
  /** 业务订单号（交易服务的订单 id） */
  bizOrderNo: number
  /** 下单用户 id */
  bizUserId: number
  /** 金额，单位**分**（后端 `total_fee` 也是分，不要传元） */
  amount: number
  /** 订单商品信息（展示在微信支付面板上） */
  orderInfo: string
  /** openid —— 微信 JSAPI 下单必传 */
  openId: string
}

/**
 * 申请小程序支付。
 *
 * <p>后端：`POST /pay/v2/pay-orders/mini-app`。
 * 成功返回二次签名后的 5 个参数，直接交给 {@link requestPayment}。
 *
 * <p><b>需要 openid</b>：它来自微信登录的 `code2session`。
 * 当前后端还没落库 openid（user 表缺字段），所以真实调用会返回
 * **说明原因的**业务错误 —— 见 `TJ_Project_Api/docs/miniapp-login.md`。
 */
export async function applyMiniAppPay(payload: MiniAppPayPayload): Promise<MiniAppPayParams> {
  const res = await payClient.post<MiniAppPayParams & { success?: boolean }>(
    `${PAY_API_PREFIX}/v2/pay-orders/mini-app`,
    {
      bizOrderNo: payload.bizOrderNo,
      bizUserId: payload.bizUserId,
      amount: payload.amount,
      payChannelCode: WX_PAY_CHANNEL,
      payType: PAY_TYPE.MINI_APP,
      orderInfo: payload.orderInfo,
      openId: payload.openId,
    },
  )

  const data = res.data
  if (!data?.prepayId) {
    // 后端在渠道失败时会抛业务异常；走到这里说明返回体结构不符预期
    throw new Error('支付参数不完整，请稍后重试')
  }
  return data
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
      package: `prepay_id=${params.prepayId}`,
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

/**
 * 查询支付结果。
 *
 * <p>后端：`GET /pay/v2/pay-orders/{bizOrderId}/status`。
 * ⚠️ 支付面板回调成功**不等于**钱已到账 —— 微信是异步通知，
 * 所以支付后应以本接口（或后端回调后的订单状态）为准。
 */
export async function queryPayResult(bizOrderId: number): Promise<{ status: number }> {
  const res = await payClient.get<{ status: number }>(
    `${PAY_API_PREFIX}/v2/pay-orders/${bizOrderId}/status`,
  )
  // uni-network 的 `data` 在类型上是可选的。没有响应体时按"查询失败"处理，
  // 而不是把 undefined 当成 `{ status: undefined }` 传给调用方
  if (!res.data) {
    throw new Error('查询支付结果失败，请稍后在订单中查看')
  }
  return res.data
}
