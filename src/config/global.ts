/**
 * 全局常量（与用户端 `TJ_Project_Protal/src/config/global.ts` 同名同义）。
 *
 * 小程序端**没有 sessionStorage**：持久化统一走 uni 的同步存储 API
 * （`uni.setStorageSync` / `uni.getStorageSync`），所以在 pinia 的 persist 配置里
 * 用的是自定义 storage 适配器（见 `src/stores/user.ts`）。
 */
export const prefix = ''

/** 访问令牌在本地存储里的键名（与用户端同名，便于两端对照排查） */
export const TOKEN_NAME = 'token'

/** 用户信息在本地存储里的键名 */
export const USER_KEY = 'userInfo'

/** 不需要登录就能访问的页面路径（小程序里用 `uni.navigateTo` 前的白名单校验） */
export const WHITE_LIST_PAGES: readonly string[] = ['/pages/login/index']
