/**
 * 用户接口（小程序端）。
 */

import type { UserInfo } from '@/stores/user'
import { get, put } from '@/utils/request'
import { USER_API_PREFIX } from './prefix'

/**
 * 获取当前登录用户资料。
 *
 * <p>后端：`GET /user/v2/users/me`（需要 token）。
 * 返回结构与门户/后台共用同一份 `UserDetailVO`（见 `stores/user.ts` 的 `UserInfo`）。
 *
 * <p>登录后立刻拉一次，用于把昵称/头像填进「我的」页与顶栏。
 * 拉取失败**不应该**让登录失败，所以调用方要自己 try/catch（见 `pages/login/index.vue`）。
 */
export function getCurrentUser(): Promise<UserInfo> {
  return get<UserInfo>(`${USER_API_PREFIX}/v2/users/me`)
}

/** 可修改的资料字段 */
export interface UserUpdatePayload {
  /** 昵称 */
  name?: string
  /** 头像地址 */
  icon?: string
}

/**
 * 修改当前用户资料。
 *
 * <p>后端：`PUT /user/v2/users`（需要 token）。
 * 只提交要改的字段 —— 后端按非空字段更新，传空串会被当成"要清空"。
 * 所以这里把 undefined 的字段直接过滤掉，不要传 `{ name, icon: undefined }`。
 */
export function updateUser(payload: UserUpdatePayload): Promise<void> {
  const body: UserUpdatePayload = {}
  if (payload.name !== undefined) {
    body.name = payload.name
  }
  if (payload.icon !== undefined) {
    body.icon = payload.icon
  }
  return put<void>(`${USER_API_PREFIX}/v2/users`, body)
}
