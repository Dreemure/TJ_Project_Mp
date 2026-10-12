import type { ApiResponse, Id } from './types'
/**
 * 账号与用户信息接口（网关前缀 `/auth` 与 `/user`）。
 *
 * 本轮按后端真实契约改掉的三处"猜出来的"契约（都会静默出错，必须对齐）：
 *   1. **登录返回的是一个字符串 token**（`AccountController#loginByPw` 返回 `String`），
 *      不是 `{ token, userInfo }` 对象；
 *   2. **验证码与注册都不在 `/auth`**：发验证码是 `POST /user/v2/users/verify-code`，
 *      注册是 `POST /user/v2/students/register`（tj-user 的 Controller），
 *      老前端的 `/auth/v2/code/verifycode`、`/auth/v2/users/register` 后端根本不存在；
 *   3. **用户信息字段是 `name` / `icon` / `cellPhone`**（`UserDetailVO`），
 *      不是老前端猜的 `nickname` / `avatar` / `phone`。
 *
 * 登录表单必须走**请求体**（后端是 `@RequestBody LoginFormDTO`），
 * 用 query 传参会 400 —— 老前端的验证码登录就是这么挂的。
 */
import request from '@/utils/request'
import { AUTH_API_PREFIX, USER_API_PREFIX } from './prefix'

// ============================================================
//  登录类型常量
// ============================================================

/** 登录方式：1 密码登录 2 手机验证码登录（与后端 `LoginFormDTO#type` 一致） */
export const LOGIN_TYPE = {
  PW: 1,
  PHONE: 2,
} as const

export type LoginType = (typeof LOGIN_TYPE)[keyof typeof LOGIN_TYPE]

// ============================================================
//  登录 / 注册
// ============================================================

/**
 * 登录表单，对应后端 `LoginFormDTO`。
 *
 * 密码登录（type=1）传 `username` 或 `cellPhone` + `password`；
 * 验证码登录（type=2）传 `cellPhone` + `password`（**验证码放在 password 字段里**，
 * 后端就是这么取的：`loginByVerifyCode(cellPhone, password)`）。
 */
export interface LoginFormDTO {
  type: LoginType
  /** 用户名；密码登录用 */
  username?: string
  /** 手机号；验证码登录必填，密码登录也可用它当账号 */
  cellPhone?: string
  /** 密码；验证码登录时填短信验证码 */
  password: string
  /**
   * 7 天免密登录。
   *
   * 后端确实会消费它：决定 refresh token 的 Cookie 是 7 天还是会话级
   * （`AccountServiceImpl#generateToken`），所以勾选状态要如实传。
   */
  rememberMe?: boolean
}

/** 密码登录入参（`type` 由函数内部注入，调用方不需要传） */
export type UserLoginParams = Omit<LoginFormDTO, 'type'>

/** 验证码登录入参（`type` 由函数内部注入） */
export type PhoneLoginParams = Omit<LoginFormDTO, 'type'>

/** 发送验证码入参：后端是 query 参数 `phone` */
export interface VerifyCodeParams {
  /** 手机号 */
  phone: string
}

/**
 * 注册 / 重置密码表单，对应后端 `StudentFormDTO`。
 *
 * 只有三个字段：`cellPhone` + `password` + 短信 `code`。
 * 注册没有"用户名"字段，登录名就是手机号（`username` 由后端按手机号生成）。
 */
export interface StudentFormDTO {
  cellPhone: string
  password: string
  /** 短信验证码 */
  code: string
}

// ============================================================
//  用户信息
// ============================================================

/**
 * 当前登录用户信息，对应后端 `UserDetailVO`。
 *
 * 字段名易错点：昵称是 `name`、头像是 `icon`、手机号是 `cellPhone`
 * （老前端写的 `nickname` / `avatar` / `phone` 后端不返回）。
 */
export interface UserDetailVO {
  id: Id
  /** 昵称 / 用户名 */
  name?: string
  /** 头像 */
  icon?: string
  /** 手机号 */
  cellPhone?: string
  /** 登录用户名（学生就是手机号） */
  username?: string
  email?: string
  qq?: string
  /** 个人介绍 */
  intro?: string
  province?: string
  city?: string
  district?: string
  /** 性别：0 男，1 女 */
  gender?: number
  /** 注册时间 */
  createTime?: string
  /** 角色名称 */
  roleName?: string
}

/** 兼容旧名：页面与 store 仍在 import `UserInfo`，形状与 `UserDetailVO` 一致 */
export type UserInfo = UserDetailVO

/**
 * 更新当前登录用户信息，对应后端 `UserFormDTO`（继承 `UserDTO`）。
 *
 * ⚠️ 后端把 `oldPassword` 与 `password` 都标了 `@NotNull`：也就是说**改资料也必须带这两个字段**，
 * 想"只改昵称"也得把原密码和新密码一起传。
 * 这是后端契约的现状（见 `tj-user/.../UserFormDTO.java`），前端只如实对齐，不在这里做兼容垫片。
 */
export interface UserFormDTO {
  /** 昵称 */
  name?: string
  /** 头像 */
  icon?: string
  cellPhone?: string
  email?: string
  qq?: string
  intro?: string
  province?: string
  city?: string
  district?: string
  /** 性别：0 男，1 女 */
  gender?: number
  /** 原密码（后端必填） */
  oldPassword: string
  /** 新密码（后端必填） */
  password: string
}

/** 兼容旧名：页面仍在 import `UpdateUserInfoParams`，形状与 `UserFormDTO` 一致 */
export type UpdateUserInfoParams = UserFormDTO

// ============================================================
//  接口
// ============================================================

/**
 * 手机验证码登录。
 *
 * 返回 `data` 就是 access token 字符串（不是对象）；
 * 请求体必须走 `data`（后端 `@RequestBody`），并且带上 `withCredentials`
 * 才能收到写回 Cookie 的 refresh token。
 */
export function phoneLogins(params: PhoneLoginParams): Promise<ApiResponse<string>> {
  return request({
    url: `${AUTH_API_PREFIX}/v2/accounts/login`,
    method: 'post',
    data: { ...params, type: LOGIN_TYPE.PHONE },
    withCredentials: true,
  })
}

/** 账号密码登录（返回 access token 字符串） */
export function userLogins(data: UserLoginParams): Promise<ApiResponse<string>> {
  return request({
    url: `${AUTH_API_PREFIX}/v2/accounts/login`,
    method: 'post',
    data: { ...data, type: LOGIN_TYPE.PW },
    withCredentials: true,
  })
}

/**
 * 发送短信验证码。
 *
 * 路径在 tj-user（`POST /user/v2/users/verify-code?phone=`），不是 `/auth`；
 * 后端 5 分钟内复用旧码，天然按手机号限流。
 */
export function verifycode(params: VerifyCodeParams): Promise<ApiResponse<null>> {
  return request({
    url: `${USER_API_PREFIX}/v2/users/verify-code`,
    method: 'post',
    params,
  })
}

/** 学员注册（手机号 + 密码 + 验证码；后端返回 void） */
export function userRegist(params: StudentFormDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${USER_API_PREFIX}/v2/students/register`,
    method: 'post',
    data: params,
  })
}

/** 获取当前登录用户信息 */
export function getUserInfo(): Promise<ApiResponse<UserDetailVO>> {
  return request({
    url: `${USER_API_PREFIX}/v2/users/me`,
    method: 'get',
  })
}

/** 更新当前登录用户信息（含改密） */
export function updateUserInfo(params: UserFormDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${USER_API_PREFIX}/v2/users`,
    method: 'put',
    data: params,
  })
}

/**
 * 修改当前登录用户的绑定手机号。
 *
 * 对应后端 `PUT /user/v2/users/phone`（`UpdatePhoneDTO`）。
 *
 * ⚠️ 后端**当前不校验短信验证码**（短信通道未接通），只校验手机号格式与是否被占用。
 * 接入短信后这里要多传一个 `code`，与注册/重置密码的流程对齐。
 */
export function updatePhone(cellPhone: string): Promise<ApiResponse<null>> {
  return request({
    url: `${USER_API_PREFIX}/v2/users/phone`,
    method: 'put',
    data: { cellPhone },
  })
}

/** 退出登录（会清掉服务端 refresh token 与 Cookie） */
export function userLogout(): Promise<ApiResponse<null>> {
  return request({
    url: `${AUTH_API_PREFIX}/v2/accounts/logout`,
    method: 'post',
    withCredentials: true,
  })
}
