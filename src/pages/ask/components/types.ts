/**
 * 提问页（`/pages/ask/index`）用到的类型。
 *
 * 字段口径以 `@/api/classDetails`（= 用户端同一份接口层）为准：
 *   - 新增 / 编辑提问 → tj-learning `QuestionFormDTO`
 *   - 章节选项       → tj-course `CataVO`（章 → sections）
 *
 * ⚠️ id 一律用 `Id`（`number | string`）：雪花 id 到前端是**字符串**，不要 `Number()`（会截断）。
 */
import type { Id } from '@/api/types'

/** 页面入参：`/pages/ask/index?id=<课程id>&queryId=<问题id>&type=edit&title=<课程名>` */
export interface AskRouteQuery {
  /** 课程 id（提问必须挂在某门课程下） */
  id?: string
  /** edit 表示编辑已有问题 */
  type?: string
  /** 编辑模式下要修改的问题 id */
  queryId?: string
  /** 课程名称，仅用于展示 */
  title?: string
}

/** 下拉选项：uview-pro 的 u-select 用 value / label 解析 */
export interface SelectOption {
  value: Id
  label: string
}

/** 提交问题表单（对应 QuestionFormDTO；章节未选择时为 undefined，提交前由 isSend 拦住） */
export interface AskForm {
  courseId: Id
  /** 章 id */
  chapterId?: Id
  /** 小节 id */
  sectionId?: Id
  title: string
  anonymity: boolean
  description: string
}
