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

import { post } from '@/utils/request'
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
  /** 微信 openid；手机号登录的账号为 null（所以它不能发起小程序支付） */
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
   * 刷新令牌（一次性，30 天）。`null` = 服务端本次没能签发
   * （它的存储依赖 Redis，Redis 不可用时后端选择"照常登录、只是没有续期能力"）。
   *
   * <p>⚠️ 前端不要自己拿它去调 `/api/auth/refresh`：续期逻辑**只有一处**，
   * 在 `utils/request.ts` 的单飞刷新里。另起一套的后果很严重 ——
   * refresh token 是一次性的且带重放检测，两个地方同时刷会互相作废，
   * 并让后端判定"凭证泄露"从而吊销整条会话链（用户被强制下线）。
   */
  refreshToken: string | null
  /** refresh 有效期（秒）；没有 refreshToken 时为 0 */
  refreshExpiresIn: number
  userInfo: MpAccount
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

/** 微信登录的入参 */
export interface WxLoginPayload {
  /** `wx.login()` 返回的 code（一次性） */
  code: string
  /** 可选：昵称，仅首次登录时落库 */
  nickName?: string
  /** 可选：头像地址，仅首次登录时落库 */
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
 * <p>⚠️ 手机号登录的账号**没有 openid**，因此发起小程序支付时后端会明确拒绝
 * （微信小程序支付必须要 openid）。这是产品层面的已知边界，不是 bug ——
 * 页面把后端的提示原样展示即可，见 `api/pay.ts` 的注释。
 */
export function phoneLogin(payload: { code: string }): Promise<LoginResult> {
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
 * <h3>⚠️ 必须把**本地**的 refreshToken 一起传上去（这是这套设计里最容易搞错的一点）</h3>
 * 后端的 `revokeSessionOnLogout(refreshToken, accountId)` 分两条完全不同的路：
 * <ul>
 *   <li><b>带了</b> refreshToken → `{ mode: 'chain', chains: 1 }`，**只吊销本机这一条会话**，
 *       用户在平板/其它小程序上的登录不受影响；</li>
 *   <li><b>没带</b> → `{ mode: 'all' }`，吊销该账号**全部** refresh 会话，
 *       并把各条链配对的 access token jti 一并拉黑（"宁杀错不放过"的兜底）。</li>
 * </ul>
 * 后者是给"老客户端 / 手工调用 / 凭证已经丢了"准备的兜底。日常登出**少传这一个字段**，
 * 结果就是"我只在这个手机上退了登录，结果其它设备也全被踢了"—— 没有报错、没有提示，
 * 用户只会觉得"这 App 老是自己掉线"。所以调用方必须先把 store 里的 refreshToken 取出来再调。
 *
 * <p>⚠️ 因此**调用顺序不能反**：必须在 `userStore.clear()` **之前**调用本函数。
 * 清完本地登录态再调，refreshToken 已经没了，只能走上面那条"全杀"的路。
 *
 * <p>⚠️ 本地没有 refreshToken 时（登录时 Redis 抖过、服务端没签发）只能不带 body 调 ——
 * 那是服务端定义的兜底语义，前端不替它做决定。
 */
export function logout(payload?: { refreshToken?: string }): Promise<LogoutResult> {
  // toast: false —— 失败提示由页面自己给：这里要区分"服务端会话可能没注销"这种
  // 请求层不知道的信息，让它再弹一句会变成两个 toast 打架
  return post<LogoutResult>(`${AUTH_API_PREFIX}/logout`, payload ?? {}, { toast: false })
}
