/**
 * 认证接口（小程序端）。
 *
 * <p>公开后端是 `TJ_Project_Mp_Api`（Elysia BFF）。登录由 BFF 完成；业务请求再由
 * BFF 通过 Java 网关访问领域服务。两个登录端点：
 * <ul>
 *   <li>{@link wxLogin} → `POST /api/auth/wx-login`：`wx.login()` 的 code 换 openid，
 *       首次登录自动建 `mp_account`；</li>
 *   <li>{@link phoneLogin} → `POST /api/auth/phone-login`：`getPhoneNumber` 回调的 code
 *       换手机号，按手机号**只读匹配** Java 侧的老账号（`link_user_id`）。</li>
 * </ul>
 * 两者返回同一个形状（`{ token, expiresIn, userInfo }`），所以登录页的收尾逻辑只有一份。
 *
 * <h3>⚠️ 与老实现的三处关键差异（每一条都曾经写错过）</h3>
 * <ol>
 *   <li><b>token 由本服务自己签发</b>（HS256，`iss=tj-mp-server`）。
 *       Java 侧签的 token 在这里**无效**，反之亦然 —— 算法与签发方都不同。
 *       所以小程序不能复用门户/后台那套登录态。</li>
 *   <li><b>没有 `type` 字段了</b>。老实现是同一个端点用 `type: 3/4` 区分
 *       "微信登录 / 手机号登录"（Java 侧的 `WxLoginFormDTO`）；这边是两个端点，
 *       各自只要自己需要的那个 code。多传 `type` 会被后端忽略（不报错），
 *       但会让后来人以为"这里还得传 type"。</li>
 *   <li><b>手机号登录**不需要** `wx.login()` 的 code</b>。后端只用
 *       `getPhoneNumber` 返回的那个 code 去换手机号。老实现要同时传两个 code，
 *       是因为 Java 侧要一并校验"是同一个微信用户"—— 这里不需要，
 *       少一次 `uni.login()` 也就少一次失败点。</li>
 * </ol>
 */

import { get, post } from '@/utils/request'
import { AUTH_API_PREFIX } from './prefix'

/**
 * 小程序账号（对应后端 `AccountView`）。
 *
 * <p>⚠️ `accountId` 与 `userId` 是**两个不同的 id**，别混用：
 * `accountId` 是本服务自己的 `mp_account.id`；`userId` 是**业务 id**
 * （= `link_user_id`，没关联到老账号时等于 `accountId`）。
 * 学习、订单这些业务表用的都是 `userId`。
 */
export interface MpAccount {
  accountId: string
  userId: string
  /** 微信 openid，缺失时无法发起小程序支付。 */
  openid: string | null
  cellPhone: string | null
  name: string | null
  icon: string | null
  gender: number
  email: string | null
  birthday: string | null
  province: string | null
  city: string | null
  intro: string | null
  /** 是否已按手机号关联到 Java 侧的老账号 */
  linked: boolean
  /** 1-正常 0-禁用 */
  status: number
  lastLoginTime: string | null
  createTime: string | null
}

/** 登录结果（`/api/auth/wx-login` 与 `/api/auth/phone-login` 同形） */
export interface LoginResult {
  token: string
  /** 访问令牌有效期（秒）。短 TTL（默认 30 分钟）+ refresh 轮换，见下 */
  expiresIn: number
  /**
   * 一次性刷新令牌，默认有效期 30 天。`null` 用于兼容旧响应，当前 BFF 必须创建会话后才返回登录成功。
   * 由 `utils/request.ts` 统一协调并发续期。重复使用同一刷新令牌可能触发重放检测并吊销会话。
   */
  refreshToken: string | null
  /** refresh 有效期（秒）；没有 refreshToken 时为 0 */
  refreshExpiresIn: number
  userInfo: MpAccount
}

/**
 * 在微信小程序里调用 `uni.login()` 获取一次性 code，每次登录重新获取。
 * 其他运行环境返回提示，由调用方展示。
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

/** 微信登录的入参 */
/** 图形验证码（登录前人机校验，校验一次即失效）。 */
export interface CaptchaResult {
  captchaId: string
  /** data:image/png;base64,...，可直接给 <image> 用 */
  image: string
  expiresIn: number
}

/** 拉取一张新的图形验证码。 */
export function getCaptcha(): Promise<CaptchaResult> {
  return get<CaptchaResult>(`${AUTH_API_PREFIX}/captcha`, undefined, { auth: false, toast: false })
}

export interface WxLoginPayload {
  /** `wx.login()` 返回的 code（一次性） */
  code: string
  /** 图形验证码 id（`getCaptcha()` 返回） */
  captchaId: string
  /** 用户输入的 4 位验证码 */
  captchaCode: string
  /** 可选昵称，BFF 在登录时更新。 */
  nickName?: string
  /** 可选头像地址，BFF 在登录时更新。 */
  avatarUrl?: string
}

/**
 * 微信一键登录。
 * 接口：`POST /api/auth/wx-login`
 *
 * @returns token 与账号信息（页面拿到后**不用再调一次 `/api/auth/me`**，
 *          登录响应里已经带了完整的 `AccountView`）
 */
export function wxLogin(payload: WxLoginPayload): Promise<LoginResult> {
  return post<LoginResult>(
    `${AUTH_API_PREFIX}/wx-login`,
    payload,
    // 登录失败的错误提示由页面自己给（要区分文案），这里统一 toast 会重复
    { auth: false, toast: false },
  )
}

/**
 * 手机号一键登录。
 * 接口：`POST /api/auth/phone-login`
 *
 * 手机号登录按手机号创建或查找账号。若账号缺少 openid，小程序预下单会要求先用微信登录。
 */
export function phoneLogin(payload: {
  code: string
  captchaId: string
  captchaCode: string
}): Promise<LoginResult> {
  return post<LoginResult>(
    `${AUTH_API_PREFIX}/phone-login`,
    payload,
    { auth: false, toast: false },
  )
}

/**
 * 登出（`POST /api/auth/logout`）的返回。
 *
 * <p>`refreshRevoked.mode` 是**服务端真的做了什么**的如实汇报，不是提示语：
 * `chain` = 只吊销了本机这一条会话；`all` = 把该账号所有设备的会话都吊销了；
 * `none` = 该账号本来就没有可吊销的 refresh 会话（例如它一直没登录成功过）。
 */
export interface LogoutResult {
  loggedOut: boolean
  refreshRevoked: {
    mode: 'chain' | 'all' | 'none'
    chains: number
  }
}

/**
 * 退出登录。
 * 接口：`POST /api/auth/logout` 🔒（需要带 access token）
 *
 * 传 `refreshToken` 时只注销 access token 对应的会话，省略时注销该账号的全部会话。
 * BFF 通过 access token 确定账号和当前会话，`refreshToken` 字段是否存在用于选择注销范围。
 * 调用应在 `userStore.clear()` 之前，以便请求仍能携带本地凭证。
 */
export function logout(payload?: { refreshToken?: string }): Promise<LogoutResult> {
  // toast: false —— 失败提示由页面自己给：这里要区分"服务端会话可能没注销"这种
  // 请求层不知道的信息，让它再弹一句会变成两个 toast 打架
  return post<LogoutResult>(`${AUTH_API_PREFIX}/logout`, payload ?? {}, { toast: false })
}
