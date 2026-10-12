/**
 * 登录用户状态（小程序端）。
 *
 * 与用户端 `TJ_Project_Protal/src/stores/user.ts` 的差异只有**存储后端**：
 * 小程序没有 `sessionStorage`，用 `uni.setStorageSync` / `uni.getStorageSync` 做适配器
 * （pinia-plugin-persistedstate v4 的 storage 接口是同步的 getItem/setItem/removeItem）。
 */
import type { UserInfo as ApiUserInfo } from '@/api/user'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { TOKEN_NAME, USER_KEY } from '@/config/global'

type UserInfo = Partial<ApiUserInfo>

const createInitUserInfo = (): UserInfo => ({})

/**
 * pinia 持久化的 uni 存储适配器。
 *
 * 必须用**同步** API：pinia 的持久化插件在 store 创建/变更时同步读写，
 * 用 `uni.getStorage`（异步）会拿不到值，表现为"刷新后登录态丢失"。
 */
const uniStorage = {
  getItem: (key: string): string | null => {
    const value = uni.getStorageSync(key)
    return value === '' || value === undefined || value === null ? null : String(value)
  },
  setItem: (key: string, value: string): void => {
    uni.setStorageSync(key, value)
  },
  removeItem: (key: string): void => {
    uni.removeStorageSync(key)
  },
}

export const useUserStore = defineStore(
  'user',
  () => {
    const token = ref<string>(String(uni.getStorageSync(TOKEN_NAME) || ''))
    const userInfo = ref<UserInfo>(uni.getStorageSync(USER_KEY) || createInitUserInfo())

    const setToken = (newToken: string): void => {
      token.value = newToken
    }

    const setUserInfo = (info: UserInfo): void => {
      userInfo.value = info
    }

    const logout = (): void => {
      token.value = ''
      userInfo.value = createInitUserInfo()
    }

    const removeToken = (): void => {
      token.value = ''
    }

    const isLogin = (): boolean => token.value !== ''

    return {
      token,
      userInfo,
      isLogin,
      setToken,
      setUserInfo,
      logout,
      removeToken,
    }
  },
  {
    persist: {
      storage: uniStorage,
      pick: ['token', 'userInfo'],
    },
  },
)

/** 组件外获取 store 实例 */
export function getUserStore() {
  return useUserStore()
}
