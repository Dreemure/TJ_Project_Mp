/**
 * 认证接口（小程序端）。
 *
 * <p>后端接口：{@code POST /auth/v2/accounts/wx/login}（在网关白名单内，不需要预先带 token）。
 * 请求体见 {@link WxLoginPayload}，`type` 区分两种登录方式：
 * 3 = 微信一键登录（只传 code）、4 = 手机号一键登录（code + phoneCode）。
 */

import { post } from '@/utils/request'

/** 登录方式，与后端 `WxLoginFormDTO.type` 对齐 */
export const WX_LOGIN_TYPE = {
  /** 微信一键登录：只调 wx.login() */
  MINIPROGRAM: 3,
  /** 手机号一键登录：wx.login() + getPhoneNumber */
  PHONE: 4,
} as const

export interface WxLoginPayload {
  type: number
  /** `wx.login()` 返回的 code */
  code: string
  /** `getPhoneNumber` 回调返回的 code（仅手机号登录需要） */
  phoneCode?: string
  rememberMe?: boolean
}

/**
 * 调 `uni.login()` 拿 code。
 *
 * <p>⚠️ 两个要点：
 * <ol>
 *   <li>code **一次性**，用过就失效（重复使用微信侧返回 40163）。
 *       所以每次点登录都要重新获取，不能在页面里缓存复用。</li>
 *   <li>H5 端没有 `uni.login`（它是小程序/App 的能力）。这里用**运行时判断**
 *       提前拒绝并给出可读提示；不用条件编译是因为 `#ifdef` 分支里的 `return`
 *       会让 build 报"不可达代码"警告，而运行时判断同样有效且更简单。</li>
 * </ol>
 */
export function getWxCode(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    if (!isWeixinMiniProgram()) {
      reject(new Error('当前环境不支持微信登录，请在微信小程序中打开'))
      return
    }

    uni.login({
      provider: 'weixin',
      success: (res) => {
        if (res.code) {
          resolve(res.code)
        }
        else {
          reject(new Error('未获取到微信登录凭证，请重试'))
        }
      },
      fail: () => {
        reject(new Error('微信登录失败，请重试'))
      },
    })
  })
}

/**
 * 是否运行在微信小程序里。
 *
 * <p>用 `uni.getSystemInfoSync().uniPlatform` 判断（uni-app 的跨端标识），
 * 而不是读 `window` / `wx` —— 后者在 App 与各家小程序里表现不一致。
 */
export function isWeixinMiniProgram(): boolean {
  try {
    return uni.getSystemInfoSync().uniPlatform === 'mp-weixin'
  }
  catch {
    return false
  }
}

/**
 * 换取手机号的 code。
 *
 * <p>⚠️ 这个 code **只能通过 `<button open-type="getPhoneNumber">` 的点击回调拿到**，
 * 不能主动调用 —— 微信要求"用户主动授权"这个动作必须由按钮触发。
 * 所以 `pages/login/index.vue` 里的按钮必须带 `open-type`，
 * 而不是普通按钮加 `@click` 调一个方法。
 */
export interface PhoneAuthEvent {
  detail: {
    /** 用户同意后才有值；拒绝授权时为空 */
    code?: string
    errMsg?: string
  }
}

/** 把 getPhoneNumber 回调里的 code 取出来，没有则抛出可读错误 */
export function extractPhoneCode(event: PhoneAuthEvent): string {
  const code = event?.detail?.code
  if (!code) {
    // 常见原因：用户点了"拒绝"。给出明确提示而不是静默失败
    throw new Error('需要授权手机号才能登录')
  }
  return code
}

/**
 * 小程序登录。
 *
 * @param payload 登录参数
 * @returns access token
 */
export function wxLogin(payload: WxLoginPayload): Promise<string> {
  return post<string>(
    '/auth/v2/accounts/wx/login',
    payload,
    // 登录失败的错误提示由页面自己给（要区分文案），这里统一 toast 会重复
    { auth: false, toast: false },
  )
}
