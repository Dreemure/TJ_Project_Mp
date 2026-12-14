import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { readPreviewProfile } from '@/preview/account'
import { isLocalH5Preview } from '@/preview/mode'
import { getStorage, removeStorage, setStorage } from '@/utils/storage'

/**
 * 用户信息。
 *
 * <p>字段来自小程序后端 `GET /api/auth/me`（`AccountView`），
 * 映射函数是 `api/user.ts` 的 `toUserInfo`。这里只声明小程序端实际会用到的几个，
 * 避免维护一份用不上的完整镜像。
 */
export interface UserInfo {
  /**
   * 用户 id —— ⚠️ **字符串**，不是数字。
   *
   * <p>雪花 id 是 19 位十进制（`1549025085494521857`），超过 JS 的
   * `Number.MAX_SAFE_INTEGER`（2^53 − 1）。用 `number` 接可能丢失精度，
   * 表现为"登录后拉自己的资料，返回的却是别人的/查不到"。
   *
   * <p>取值是后端的 `userId`（业务 id = `link_user_id ?? accountId`），
   * 不是 `accountId` —— 学习/订单这类业务接口认的是前者。
   */
  id?: string
  /** 昵称 */
  name?: string
  /** 头像地址 */
  icon?: string
  /** 手机号 */
  cellPhone?: string
  /** 邮箱（仅内存态，不落本地 Storage） */
  email?: string
  /**
   * 用户在本小程序下的 openid。
   *
   * <p>现在**真的有值了**：后端自己的 `tj_user.mp_account` 表有 `openid` 列
   * （Java 侧的 `tj_user.user` 没有，那正是当初登录链路走不通的原因）。
   *
   * <p>⚠️ 手机号登录的账号这里是 `undefined`（那种登录方式拿不到 openid），
   * 而微信小程序支付**必须**有 openid —— 所以这类账号发起支付时后端会明确拒绝。
   * 前端不需要自己判断（也不该判断），把后端的提示展示出来即可。
   */
  openId?: string
}

/**
 * 认证相关的本地键。
 *
 * <p>只存两个键：会话（访问令牌 + refresh + 过期时间）和**精简后的**用户资料。
 * 手机号、openId 等敏感字段不落盘 —— 具体边界见 `docs/local-storage.md`。
 */
const SESSION_KEY = 'tj.auth.session'
const PROFILE_KEY = 'tj.auth.profile'
/** 旧版本单独写的明文 access token（升级时清理，见 `purgeLegacyPlaintextCredentials`） */
const LEGACY_TOKEN_KEY = 'mpToken'
/** 旧版本 pinia 持久化插件的 store id，里面是包含手机号/openId 的整份 state */
const LEGACY_PERSIST_KEY = 'user'
/** 拿不到会话有效期时，用户资料的兜底保留时间（30 天） */
const PROFILE_FALLBACK_TTL = 30 * 24 * 60 * 60 * 1000

/** 落盘的会话形状；字段都按"白名单"逐个校验，避免旧数据/被篡改的数据直接进内存 */
interface PersistedSession {
  token: string
  refreshToken: string
  accessExpiresAt: number
  refreshExpiresAt: number
}

/** 落盘的用户资料：只保留展示必需字段（不含 cellPhone / openId） */
interface PersistedProfile {
  id?: string
  name?: string
  icon?: string
}

/**
 * 清理旧版本留下的明文凭证。
 *
 * <p>旧实现有两条写入路径：`uni.setStorageSync('mpToken', token)` 和
 * pinia 持久化插件写 `user` 键（整份 state，含 token、refreshToken、手机号、openId）。
 * 升级时既拿不到旧 token 的真实过期时间，也无法把手机号安全迁移到白名单格式，
 * 因此**直接删除**：用户升级后首次打开需要重新登录一次。这是有意为之的取舍，
 * 不是遗漏 —— 保留一个过期时间未知的明文 token 比强制重登风险更大。
 */
function purgeLegacyPlaintextCredentials(): void {
  removeStorage(LEGACY_TOKEN_KEY)
  removeStorage(LEGACY_PERSIST_KEY)
}

export const useUserStore = defineStore('user', () => {
  /**
   * 访问令牌。
   *
   * ⚠️ 这里原来是 `ref('null')` —— 注意是**字符串** `'null'`，不是 `null`。
   * 字符串 `'null'` 是 **truthy**，所以任何 `if (token)` / `Boolean(token)` 判断
   * 都会认为"已登录"，导致未登录状态被当成已登录渲染。
   * 改为空字符串：`''` 是 falsy，语义明确，也便于直接拼到请求头里判断。
   */
  const token = ref('')

  /**
   * 刷新令牌（对应后端 `POST /api/auth/login*` 返回的 `refreshToken`）。
   *
   * <h3>它和后端的关系</h3>
   * 后端签发的是"短 TTL 访问令牌 + 30 天有效的一次性 refresh token"。
   * 访问令牌过期后由 `utils/request.ts` 自动拿它去换新的一对
   * （换完旧的立刻失效，所以**并发刷新必须单飞**，否则会互相作废、
   * 还会触发后端的重放检测把整条会话链吊销 → 用户被强制下线）。
   *
   * <h3>⚠️ 安全边界（如实说明，不要读成"它是安全的"）</h3>
   * 它和 `token` 存在**同一个本地 Storage** 里（小程序的 Storage 没有加密、
   * 也没有 Keychain/Keystore 可用）。也就是说：
   *   · 能读到 `token` 的攻击者，**必然也能读到这个 refreshToken**；
   *   · 它不会因为"更长命"而更值钱 —— 两者的泄露面完全重合。
   * 它真正的价值不在"存得安全"，而在两件事：
   *   1. **访问令牌可以做到很短**（30 分钟），从而把泄露窗口从 7 天压到 30 分钟；
   *   2. 服务端能**吊销**它（一次性 + 重放检测），而 JWT 天生做不到。
   * 换句话说：它换来的是"可吊销 + 短窗口"，不是"更抗偷"。
   */
  const refreshToken = ref('')

  /**
   * 令牌过期时间戳（毫秒，0 = 后端没给/未知）。
   *
   * <p>存它们的目的：启动时能直接丢弃过期会话，请求前能提前拦截，
   * 不必等一次 401 往返；Storage 信封的 TTL 也用同一个时间。
   */
  const accessExpiresAt = ref(0)
  const refreshExpiresAt = ref(0)

  /** 用户资料；未登录或尚未拉取时为 null */
  const userInfo = ref<UserInfo | null>(null)

  /** 会话的绝对终点：优先 refresh 的过期时间，没有 refresh 才看 access */
  function sessionEndsAt(): number {
    const refreshEnd = refreshToken.value ? refreshExpiresAt.value : 0
    const accessEnd = accessExpiresAt.value
    return Math.max(refreshEnd, accessEnd)
  }

  /**
   * 会话是否已过期。
   *
   * <p>refresh 还在就认为会话可用（access 过期由 `request.ts` 自动续期）；
   * 两者都过期才返回 true。后端没给 expiresIn 时（例如测试脚本）返回 false，
   * 保持"交给服务端 401 判断"的兼容行为。
   */
  function isSessionExpired(now = Date.now()): boolean {
    const end = sessionEndsAt()
    return end > 0 && now >= end
  }

  /** 会话剩余毫秒数；未知时返回 undefined（表示不设 Storage TTL） */
  function remainingSessionTtl(): number | undefined {
    const end = sessionEndsAt()
    return end > 0 ? Math.max(0, end - Date.now()) : undefined
  }

  /** 把当前会话写进 Storage；预览模式不落盘（每次都是内存态） */
  function persistSession(): void {
    if (isLocalH5Preview) {
      return
    }
    if (!token.value) {
      removeStorage(SESSION_KEY)
      return
    }

    const ttl = remainingSessionTtl()
    if (ttl !== undefined && ttl <= 0) {
      removeStorage(SESSION_KEY)
      return
    }

    const session: PersistedSession = {
      token: token.value,
      refreshToken: refreshToken.value,
      accessExpiresAt: accessExpiresAt.value,
      refreshExpiresAt: refreshExpiresAt.value,
    }
    setStorage(SESSION_KEY, session, ttl === undefined ? {} : { ttl })
  }

  /** 只把展示必需字段写盘；手机号、openId 不落盘 */
  function persistProfile(value: UserInfo | null): void {
    if (isLocalH5Preview) {
      return
    }
    if (!value) {
      removeStorage(PROFILE_KEY)
      return
    }

    const safe: PersistedProfile = {}
    if (typeof value.id === 'string' && value.id) {
      safe.id = value.id
    }
    if (typeof value.name === 'string' && value.name) {
      safe.name = value.name
    }
    if (typeof value.icon === 'string' && value.icon) {
      safe.icon = value.icon
    }
    if (!safe.id && !safe.name && !safe.icon) {
      removeStorage(PROFILE_KEY)
      return
    }

    const ttl = remainingSessionTtl() ?? PROFILE_FALLBACK_TTL
    if (ttl <= 0) {
      removeStorage(PROFILE_KEY)
      return
    }
    setStorage(PROFILE_KEY, safe, { ttl })
  }

  function readPersistedProfile(): UserInfo | null {
    const saved = getStorage<PersistedProfile>(PROFILE_KEY)
    if (!saved || typeof saved !== 'object') {
      return null
    }

    // 逐字段白名单：即使 Storage 被写入额外字段（如 cellPhone），也不会带进内存。
    const profile: UserInfo = {}
    if (typeof saved.id === 'string' && saved.id) {
      profile.id = saved.id
    }
    if (typeof saved.name === 'string' && saved.name) {
      profile.name = saved.name
    }
    if (typeof saved.icon === 'string' && saved.icon) {
      profile.icon = saved.icon
    }
    return Object.keys(profile).length ? profile : null
  }

  function restoreSession(): void {
    const saved = getStorage<PersistedSession>(SESSION_KEY)
    if (!saved || typeof saved !== 'object' || typeof saved.token !== 'string' || !saved.token) {
      // 没有有效会话时不保留资料，避免退出/过期后仍显示昵称头像。
      removeStorage(PROFILE_KEY)
      return
    }

    const savedRefresh = typeof saved.refreshToken === 'string' ? saved.refreshToken : ''
    const savedRefreshEnd = savedRefresh && typeof saved.refreshExpiresAt === 'number'
      ? saved.refreshExpiresAt
      : 0
    const savedAccessEnd = typeof saved.accessExpiresAt === 'number' ? saved.accessExpiresAt : 0
    const end = Math.max(savedRefreshEnd, savedAccessEnd)

    if (end > 0 && Date.now() >= end) {
      removeStorage(SESSION_KEY)
      removeStorage(PROFILE_KEY)
      return
    }

    token.value = saved.token
    refreshToken.value = savedRefresh
    accessExpiresAt.value = savedAccessEnd
    refreshExpiresAt.value = savedRefreshEnd
  }

  // 启动顺序：先清旧明文凭证，再恢复新会话，最后恢复白名单资料。
  purgeLegacyPlaintextCredentials()
  restoreSession()
  userInfo.value = isLocalH5Preview ? readPreviewProfile() : readPersistedProfile()

  /** 是否已登录 —— 全项目统一用这个判断，不要在页面里各写各的 */
  const isLoggedIn = computed<boolean>(() => token.value !== '' && !isSessionExpired())
  const canViewAccount = computed(() => isLocalH5Preview || isLoggedIn.value)

  /**
   * 写入一对令牌（登录成功、以及自动刷新成功后调用）。
   *
   * ⚠️ 两个令牌必须**一起写**：只写 access token 而忘了 refresh token，
   * 表现是"30 分钟后被踢下线、且刷新永远失败"，而且不会有任何报错 ——
   * 这属于最难查的一类问题，所以这里做成一个不可分割的操作。
   *
   * @param accessToken      access token
   * @param refresh          refresh token
   * @param expiresIn        access token 剩余秒数（后端 `expiresIn`）
   * @param refreshExpiresIn refresh token 剩余秒数（后端 `refreshExpiresIn`）
   */
  function setTokens(
    accessToken: string,
    refresh: string | null,
    expiresIn = 0,
    refreshExpiresIn = 0,
  ): void {
    token.value = accessToken
    refreshToken.value = refresh ?? ''

    const now = Date.now()
    accessExpiresAt.value = Number.isFinite(expiresIn) && expiresIn > 0
      ? now + expiresIn * 1000
      : 0
    refreshExpiresAt.value = refresh && Number.isFinite(refreshExpiresIn) && refreshExpiresIn > 0
      ? now + refreshExpiresIn * 1000
      : 0

    // 旧实现：`uni.setStorageSync(TOKEN_KEY, accessToken)` + pinia persist 整份 state。
    // 现在统一走 `utils/storage`，并且只写白名单字段。
    persistSession()
  }

  function setUserInfo(value: UserInfo | null): void {
    userInfo.value = value
    persistProfile(value)
  }

  /** 清空登录态（退出登录 / 401 / 会话过期时调用） */
  function clear(): void {
    token.value = ''
    refreshToken.value = ''
    accessExpiresAt.value = 0
    refreshExpiresAt.value = 0
    userInfo.value = null
    removeStorage(SESSION_KEY)
    removeStorage(PROFILE_KEY)
    // 顺手清掉旧键：避免回滚到旧版本时又读到已经失效的明文凭证。
    removeStorage(LEGACY_TOKEN_KEY)
    removeStorage(LEGACY_PERSIST_KEY)
  }

  return {
    token,
    refreshToken,
    userInfo,
    isLoggedIn,
    canViewAccount,
    isSessionExpired,
    setTokens,
    setUserInfo,
    clear,
  }
})
