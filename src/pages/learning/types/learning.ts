import type { ChapterVO, SectionVO } from '@/api/class'
/**
 * 学习页用到的数据类型（对照 H5 用户端 `TJ_Project_Protal/src/pages/learning/types/learning.ts`）。
 *
 * 只保留小程序端真正用到的部分：**播放签名与播放进度上报整块没有移植** ——
 * 用户端的播放器是腾讯云 TCPlayer（CDN 脚本 + `window` 全局），小程序里没有 DOM/window，跑不起来。
 * 因此 `MediaSignature` / `PlayLogParams` / `CurrentPlayData`（带 moment/duration 的播放态）都不需要了。
 *
 * ⚠️ id 一律用 `Id`（`number | string`）：后端保留了 `BrowserCompatible`，
 * 雪花 id 到前端是**字符串**、小 id 是 JSON 数字，所以不要 `Number()`（会截断成另一门课）。
 */
import type { ExamOption, ExamQuestionType } from '@/api/subject'
import type { Id } from '@/api/types'

/**
 * 目录节点直接复用接口层的类型，不再另写一份：用户端是自己在页面里重声明 `ChapterItem` /
 * `SectionItem`，两套类型容易和后端 VO 走偏（`hasTest` / `trailer` / `moment` 都在 VO 里）。
 */
export type SectionItem = SectionVO
export type ChapterItem = ChapterVO

/** 小节点击事件回参：tp 1 视频小节，2 练习，3 考试，9 从练习返回，0 本章学完 */
export interface PlayHandlePayload {
  /** 被点击的小节；tp 为 0（本章学完）时没有小节 */
  item?: SectionItem
  tp: string | number
}

/** 练习 / 考试入参：type 1 练习，2 考试 */
export interface ExamInfo {
  /** 小节（或测试节点）id */
  sectionId: Id
  type: 1 | 2
  courseId: Id
}

/**
 * 作答值。
 *
 * 单选 / 多选 / 不定项绑的是 **1 起始的选项序号**（多选是数组，提交时按逗号拼接）；
 * 判断题在用户端绑布尔值，小程序里 uview-pro 的 `u-radio` 只能绑字符串 / 数字，
 * 所以这里用 `'true'` / `'false'` —— 与用户端 `String(false)` 发出去的值完全一致
 * （后端把 `'1'` 与 `'true'` 都认成「正确」，见用户端 Practise.vue 的注释）。
 */
export type AnswerValue = string | number | Array<string | number>

/**
 * 练习 / 考试的题目（接口返回的 `ExamQuestion` 叠加前端作答态）。
 *
 * 取题接口**不返回正确答案与解析**（防泄题），所以这里没有 correctAnswer / analysis，
 * 页面也不要去猜答案。
 */
export interface PracticeQuestion {
  id: Id
  /** 题干（后端字段名就是 name），可能带 HTML 片段 */
  name: string
  /** 题型：1 单选，2 多选，3 不定项，4 判断，5 主观 */
  type: ExamQuestionType
  /** 选项：后端 `ExamOptionVO` 是 `[{ key: 'A', content: '...' }]`；判断 / 主观题为空数组 */
  options: ExamOption[]
  /** 用户作答 */
  answers?: AnswerValue
  /** 分值 */
  score?: number
}

/** 学习页 tab（uview-pro 的 u-tabs 按 name 取标题） */
export interface LearningTabItem {
  name: string
}

/** 页面入参：`/pages/learning/index?id=<课程id>&sectionId=<小节id>` */
export interface LearningRouteQuery {
  id: string
  sectionId?: string
}
