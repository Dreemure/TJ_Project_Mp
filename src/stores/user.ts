import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

/**
 * 用户信息。
 *
 * 字段与后端 `UserDetailVO` 对齐（与门户 `TJ_Project_Protal`、后台 `TJ_Project_Admin` 同一份结构），
 * 只声明小程序端实际会用到的几个，避免维护一份用不上的完整镜像。
 */
export interface UserInfo {
  /** 用户 id */
  id?: number
  /** 昵称 */
  name?: string
  /** 头像地址 */
  icon?: string
  /** 角色名（如「学员」） */
  roleName?: string
  /** 手机号 */
  cellPhone?: string
  /**
   * 用户在本小程序下的 openid。
   *
   * <p>⚠️ 后端 user 表**目前还没有这个字段**，所以现在恒为 undefined。
   * 保留声明是为了让"微信支付需要 openid"这条依赖在类型层面可见 ——
   * 拿到它需要先补齐登录链路（见 `TJ_Project_Api/docs/miniapp-login.md`）。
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

    /** 用户资料；未登录或尚未拉取时为 null */
    const userInfo = ref<UserInfo | null>(null)

    /** 是否已登录 —— 全项目统一用这个判断，不要在页面里各写各的 */
    const isLoggedIn = computed<boolean>(() => token.value !== '')

    function setToken(value: string): void {
      token.value = value
      // 持久化交给 pinia 插件（`persist: true`），这里不用手写 storage
      uni.setStorageSync(TOKEN_KEY, value)
    }

    function setUserInfo(value: UserInfo | null): void {
      userInfo.value = value
    }

    /** 清空登录态（退出登录 / token 失效时调用） */
    function clear(): void {
      token.value = ''
      userInfo.value = null
      uni.removeStorageSync(TOKEN_KEY)
    }

    return { token, userInfo, isLoggedIn, setToken, setUserInfo, clear }
  },
  {
    // 持久化到本地存储：小程序重启后仍保持登录
    persist: true,
  },
)

export { TOKEN_KEY }
