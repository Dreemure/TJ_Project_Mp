/**
 * 问答详情页（`/pages/askDetails/index`）用到的类型。
 *
 * 问题与回答的形状直接复用 `@/api/classDetails` 的 `Question` / `Reply`
 * （字段已按后端 `QuestionVO` / `ReplyVO` 对齐，页面不再另写一份平行类型）。
 */
import type { Id } from '@/api/types'

/** 页面入参：`/pages/askDetails/index?id=<问题id>&detailsId=<课程id>&name=<课程名>` */
export interface AskDetailsRouteQuery {
  /** 问题 id */
  id: string
  /** 课程 id：只用于「相关问题」卡片带来的发布入口 */
  detailsId?: string
  /** 课程名称，仅展示 */
  name?: string
}

/** 回复框的回参：只收集内容与是否匿名，提交由父页面负责（与用户端一致） */
export interface CommentPayload {
  content: string
  anonymity: boolean
}

/** 被回复对象的标识（回复一条回答、或回复某条评论） */
export interface ReplyTarget {
  id: Id
  userId?: Id
}
