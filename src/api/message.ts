import type { ApiResponse, Id, PageDTO } from './types'
/**
 * 消息 / 通知相关接口（网关前缀 `/message` → tj-message）。
 *
 * 为什么参数是 `read` 而不是 `isRead`：
 *   后端收件箱表字段是 `is_read`，但**对外契约**（本轮"消息补全"冻结）统一用 `read`，
 *   与 `MessageVO.read` 同名 —— 请求参数与响应字段同名，页面不需要记两套命名。
 *   注：当前仓库里的 `UserInboxQuery#isRead` / `UserInboxDTO#isRead` 是改造前的中间状态，
 *   不属于本契约，前端不对它做兼容。
 *
 * 为什么"标记已读"拆成 `/read` 与 `/read-all`：
 *   两个动作的语义与影响面不同（单条 vs 全部），后端给了独立路径；
 *   前端不要把"全部已读"实现成循环调单条，那会产生 N 次请求。
 *
 * 身份由网关透传的 token 决定，所有接口都不接收 userId。
 */
import request from '@/utils/request'
import { MESSAGE_API_PREFIX } from './prefix'

// ============================================================
//  类型
// ============================================================

/**
 * 通知类型，取值来自 `user_inbox.type` 列注释：
 * 0 系统通知 / 1 笔记通知 / 2 问答通知 / 3 其它通知 / 4 私信。
 *
 * 用联合类型而不是 `number`：页面按类型切换跳转目标（笔记通知跳笔记、问答通知跳问题），
 * 写错常量时能在编译期发现。需要"全部类型"时传 `undefined`（不加该查询条件）。
 */
export type MessageType = 0 | 1 | 2 | 3 | 4

/** 通知类型 → 文案，页面如需展示可直接复用，避免各处硬编码数字 */
export const MESSAGE_TYPE_TEXT: Record<MessageType, string> = {
  0: '系统通知',
  1: '笔记通知',
  2: '问答通知',
  3: '其它通知',
  4: '私信',
}

/**
 * 收件箱消息，对应后端 `UserInboxDTO`（`GET /message/v2/inboxes` 返回的是 `PageDTO<UserInboxDTO>`）。
 *
 * 字段名注意三个易错点：
 *   - 已读状态叫 `read`（不是 `isRead`）；
 *   - 时间叫 `createTime`（不是 `pushTime`，表字段才是 `push_time`）；
 *   - 发送者信息是后端补齐的 `senderName` / `senderIcon`
 *     （库里只有 `publisher` 这个发送者 id，系统通知的 publisher=0，此时发送者字段会缺失）。
 */
export interface MessageVO {
  id: Id
  type: MessageType
  title: string
  content: string
  /** 是否已读 */
  read: boolean
  /** 消息时间 */
  createTime: string
  /**
   * 跳转目标的业务 id，对应后端 `UserInboxDTO#bizId`（Java `Long`）。
   *
   * 与其它 id 一样：雪花号下发是字符串、小 id 是 JSON 数字，所以类型是 `Id`；
   * 拼路由 query 时必须**原样传字符串**，`Number()` 会把雪花号截断成另一个 id（规范 §12.2）。
   * 系统通知没有业务目标，该字段为空（缺失或 null）。
   */
  bizId?: Id | null
  /**
   * 跳转目标的业务类型，对应后端 `UserInboxDTO#bizType`：如 `QA` / `COURSE` / `LEARNING`；
   * 系统通知为空。页面按它决定跳转落点（见 myMessage.vue 的 `BIZ_ROUTE`）。
   */
  bizType?: string | null
  /**
   * 跳转目标的**附加参数**，对应后端 `UserInboxDTO#bizExt`。
   *
   * 为什么需要它：`bizId` + `bizType` 只能表达「跳到一个对象」，但有些落点要**两个**值 ——
   * 典型是 `LEARNING`（学习页）需要「课程 id + 小节 id」才能直接定位到那条笔记所在的小节，
   * 而 `bizId` 只有一个。约定：主 id 放 `bizId`，第二个值放这里，
   * 具体怎么用由 `bizType` 决定（见 `myMessage.vue` 的 `BIZ_EXT_AS_SECTION`）。
   * 不需要附加参数的落点为空。
   */
  bizExt?: string | null
  /** 发送者昵称；系统消息（publisher=0）时为缺失 */
  senderName?: string
  /** 发送者头像；系统消息时为缺失 */
  senderIcon?: string
}

/** 收件箱分页查询参数 */
export interface MessagePageQuery {
  /** 通知类型；不传表示全部 */
  type?: MessageType
  /** 已读筛选：true 已读 / false 未读；不传表示全部 */
  read?: boolean
  pageNo?: number
  pageSize?: number
}

// ============================================================
//  接口
// ============================================================

/**
 * 分页查询收件箱（`GET /message/v2/inboxes`）。
 *
 * 后端只返回当前登录用户的消息，并按 `push_time` 倒序。
 */
export function getMessagePage(params: MessagePageQuery): Promise<ApiResponse<PageDTO<MessageVO>>> {
  return request({
    url: `${MESSAGE_API_PREFIX}/v2/inboxes`,
    method: 'get',
    params,
  })
}

/** 把指定消息标记为已读（`PUT /message/v2/inboxes/{id}/read`），返回 void */
export function readMessage(id: Id): Promise<ApiResponse<null>> {
  return request({
    url: `${MESSAGE_API_PREFIX}/v2/inboxes/${id}/read`,
    method: 'put',
  })
}

/** 全部标记为已读（`PUT /message/v2/inboxes/read-all`），返回 void */
export function readAllMessages(): Promise<ApiResponse<null>> {
  return request({
    url: `${MESSAGE_API_PREFIX}/v2/inboxes/read-all`,
    method: 'put',
  })
}

/**
 * 查询未读消息数（`GET /message/v2/inboxes/unread-count`）。
 *
 * 后端返回 Integer，直接就是数字，不需要再 `Number(...)` 转换。
 * 角标场景轮询这个接口比拉整页消息便宜得多。
 */
export function getUnreadCount(): Promise<ApiResponse<number>> {
  return request({
    url: `${MESSAGE_API_PREFIX}/v2/inboxes/unread-count`,
    method: 'get',
  })
}
