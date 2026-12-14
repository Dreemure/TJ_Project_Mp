/**
 * 用户接口（小程序端）—— 已接小程序自己的后端（Elysia）。
 */

import type { MpAccount } from './auth'
import type { UserInfo } from '@/stores/user'
import { readPreviewProfile, savePreviewProfile } from '@/preview/account'
import { isLocalH5Preview } from '@/preview/mode'
import { get, put } from '@/utils/request'
import { AUTH_API_PREFIX, PROFILE_API_PREFIX } from './prefix'

/**
 * 把后端的账号视图映射成前端的 `UserInfo`。
 *
 * <p>为什么要有这层映射而不是让 `UserInfo` 直接用后端的字段名：
 * `UserInfo` 是**全项目共用的展示模型**（「我的」页、个人资料页、顶栏都读它），
 * 而后端的 `AccountView` 是**接口契约**。两者的字段名恰好差两个
 * （`userId`/`id`、`openid`/`openId`），映射写在这里一次，
 * 省得每个页面各记一套字段名。
 *
 * <p>⚠️ `id` 取的是 `userId`（业务 id）而不是 `accountId`：
 * 页面拿 `id` 是去调学习/订单这类业务接口的，那些接口认的是 `userId`
 * （= `link_user_id ?? accountId`，见 `auth.service.resolveUserId`）。
 * 取 `accountId` 会在"已关联老账号"的用户身上查不到自己的数据 —— 而这不是报错，
 * 是静默返回空列表，很难往 id 上想。
 */
export function toUserInfo(account: MpAccount): UserInfo {
  return {
    id: account.userId,
    name: account.name ?? undefined,
    icon: account.icon ?? undefined,
    cellPhone: account.cellPhone ?? undefined,
    email: account.email ?? undefined,
    openId: account.openid ?? undefined,
  }
}

/**
 * 获取当前登录用户资料。
 * 接口：`GET /api/auth/me` 🔒
 *
 * <h3>为什么选 `/api/auth/me` 而不是 `/api/profile`</h3>
 * 两个端点都要登录，区别在用途：
 * <ul>
 *   <li>`/api/auth/me` 返回**账号本体**（`AccountView`）—— 正是这里要的东西，
 *       登录后立刻拉一次，把昵称/头像填进「我的」页；</li>
 *   <li>`/api/profile` 返回资料 + `missingFields`（还缺哪些字段），
 *       是给"完善资料"引导用的，字段更多、语义更偏"资料档案"。</li>
 * </ul>
 * 这个函数只关心身份与昵称头像，所以取前者。真要做资料完善引导时再加
 * `getProfile()` 打 `/api/profile`（`PUT /api/profile` 见 {@link updateUser}）——
 * 现在不加，是因为没有页面用它（多一个没人调的函数就多一处会腐烂的死代码）。
 *
 * <p>拉取失败**不应该**让登录失败，所以调用方要自己 try/catch
 * （见 `pages/login/index.vue`）。
 */
export async function getCurrentUser(): Promise<UserInfo> {
  if (isLocalH5Preview)
    return readPreviewProfile()
  return get<MpAccount>(`${AUTH_API_PREFIX}/me`).then(toUserInfo)
}

/** 可修改的资料字段（与后端 `PUT /api/profile` 的白名单一一对应） */
export interface UserUpdatePayload {
  /** 昵称 */
  name?: string
  /** 头像地址（必须 `http(s)://`，后端会挡掉 `javascript:` 这类协议） */
  icon?: string
  /** 0-未知 1-男 2-女 */
  gender?: number
  email?: string
  /** `YYYY-MM-DD` */
  birthday?: string
  province?: string
  city?: string
  intro?: string
}

/**
 * 修改当前用户资料。
 * 接口：`PUT /api/profile` 🔒
 *
 * <h3>路径是 PUT，语义是 PATCH</h3>
 * 后端**只更新显式传了的字段**，未传的不会被清空（真正的 PUT 语义"整体替换"
 * 会让只想改昵称的请求把头像是清掉）。所以这里把 `undefined` 的字段直接过滤掉，
 * 不要传 `{ name, icon: undefined }` —— 后者在 JSON 序列化后其实是安全的，
 * 但过滤掉更明确：**"不传"才等于"不改"**。
 *
 * <h3>⚠️ 写的是小程序自己的账号表</h3>
 * 它写 `tj_user.mp_account`，**不会**改 Java 侧的 `tj_user.user_detail`。
 * 也就是说同一个用户在两边的昵称可能不同 —— 这是**有意的**（各自维护），
 * 两端分别维护自己的资料，详见 `TJ_Project_Mp_Api/docs/diff-vs-java.md`。
 *
 * <p>后端响应是 `{ updated: ["name"], profile: {...} }`；这里不返回它，
 * 因为调用方已经知道自己改了什么，而"回填整份 profile"属于资料页的职责。
 */
export async function updateUser(payload: UserUpdatePayload): Promise<void> {
  if (isLocalH5Preview) {
    savePreviewProfile(payload)
    return
  }
  const body: UserUpdatePayload = {}
  if (payload.name !== undefined) {
    body.name = payload.name
  }
  if (payload.icon !== undefined) {
    body.icon = payload.icon
  }
  if (payload.gender !== undefined) {
    body.gender = payload.gender
  }
  if (payload.email !== undefined) {
    body.email = payload.email
  }
  if (payload.birthday !== undefined) {
    body.birthday = payload.birthday
  }
  if (payload.province !== undefined) {
    body.province = payload.province
  }
  if (payload.city !== undefined) {
    body.city = payload.city
  }
  if (payload.intro !== undefined) {
    body.intro = payload.intro
  }
  return put<void>(`${PROFILE_API_PREFIX}/`, body)
}
