import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { readPreviewProfile } from '@/preview/account'
import { isLocalH5Preview } from '@/preview/mode'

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

/** localStorage 里存 token 的键名；与门户/后台保持同一约定 */
const TOKEN_KEY = 'mpToken'

export const useUserStore = defineStore(
  'user',
  () => {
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
     * 它和 `token` 存在**同一个明文 Storage** 里（小程序的 Storage 没有加密、
     * 也没有 Keychain/Keystore 可用）。也就是说：
     *   · 能读到 `token` 的攻击者，**必然也能读到这个 refreshToken**；
     *   · 它不会因为"更长命"而更值钱 —— 两者的泄露面完全重合。
     * 它真正的价值不在"存得安全"，而在两件事：
     *   1. **访问令牌可以做到很短**（30 分钟），从而把泄露窗口从 7 天压到 30 分钟；
     *   2. 服务端能**吊销**它（一次性 + 重放检测），而 JWT 天生做不到。
     * 换句话说：它换来的是"可吊销 + 短窗口"，不是"更抗偷"。
     */
    const refreshToken = ref('')

    /** 用户资料；未登录或尚未拉取时为 null */
    const userInfo = ref<UserInfo | null>(isLocalH5Preview ? readPreviewProfile() : null)

    /** 是否已登录 —— 全项目统一用这个判断，不要在页面里各写各的 */
    const isLoggedIn = computed<boolean>(() => token.value !== '')
    const canViewAccount = computed(() => isLocalH5Preview || isLoggedIn.value)

    /**
     * 写入一对令牌（登录成功、以及自动刷新成功后调用）。
     *
     * ⚠️ 两个令牌必须**一起写**：只写 access token 而忘了 refresh token，
     * 表现是"30 分钟后被踢下线、且刷新永远失败"，而且不会有任何报错 ——
     * 这属于最难查的一类问题，所以这里做成一个不可分割的操作。
     */
    function setTokens(accessToken: string, refresh: string | null): void {
      token.value = accessToken
      refreshToken.value = refresh ?? ''
      // 持久化交给 pinia 插件（`persist: true`），这里不用手写 storage
      uni.setStorageSync(TOKEN_KEY, accessToken)
    }

    function setUserInfo(value: UserInfo | null): void {
      userInfo.value = value
    }

    /** 清空登录态（退出登录 / token 失效时调用） */
    function clear(): void {
      token.value = ''
      refreshToken.value = ''
      userInfo.value = null
      uni.removeStorageSync(TOKEN_KEY)
    }

    return { token, refreshToken, userInfo, isLoggedIn, canViewAccount, setTokens, setUserInfo, clear }
  },
  {
    // 持久化到本地存储：小程序重启后仍保持登录
    // （`token` 与 `refreshToken` 都在这一份 state 里，所以两者一起被持久化）
    persist: !isLocalH5Preview,
  },
)

export { TOKEN_KEY }
