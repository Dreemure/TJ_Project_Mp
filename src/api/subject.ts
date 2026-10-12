import type { ApiResponse, Id, PageDTO, PageQuery } from './types'
/**
 * 考试 / 练习相关接口（网关前缀 `/exam` → tj-exam）。
 *
 * 为什么这个文件的类型写得这么"死"：
 *   后端 `tj-exam` 之前只有题库管理接口，练习/考试是随本轮改造新加的契约，
 *   一旦冻结就必须严格照抄 —— 尤其是下面两条，写错页面会出现"能看到答案"或"提交不上"：
 *     1. **取题接口（POST /exam/v2/exams）不返回正确答案**，只给题干、类型、分值与选项；
 *        `correctAnswer` / `analysis` 只存在于详情接口（交卷后回看）。
 *     2. **提交接口就是详情接口本身**（POST /exam/v2/exams/details），
 *        老前端的 `/v2/exam-records/details` 在后端根本不存在。
 *
 * 所有 id 都是 Java `Long`：后端 `Fastjson2Config` 保留了 `BrowserCompatible`，
 * 雪花 id 会被写成字符串、小 id 是 JSON 数字，所以 id 一律用 `Id`（`number | string`）且不要数值化。
 */
import request from '@/utils/request'
import { EXAM_API_PREFIX } from './prefix'

// ============================================================
//  题目 / 选项
// ============================================================

/**
 * 题目类型。
 *
 * 取值来自 tj-exam 的 `QuestionFormDTO#type`：1 单选，2 多选，3 不定向选择，4 判断，5 主观。
 * 用联合类型而不是 `number`：页面按类型决定渲染"单选 / 多选 / 判断题"，写错值时能在编译期发现。
 */
export type ExamQuestionType = 1 | 2 | 3 | 4 | 5

/** 选项：`key` 是 A/B/C/D，`content` 是选项正文 */
export interface ExamOption {
  key: string
  content: string
}

/**
 * 取题接口返回的单道题。
 *
 * 字段名注意：题干叫 `name`（不是 `content`），这与后端题目表一致。
 * 这里**没有** `correctAnswer` / `analysis` —— 取题时不泄题，交卷后走详情接口。
 */
export interface ExamQuestion {
  id: Id
  /** 题干 */
  name: string
  type: ExamQuestionType
  /** 分值 */
  score: number
  /** 选项；判断/主观题由后端返回空数组 */
  options: ExamOption[]
}

// ============================================================
//  开始练习 / 考试
// ============================================================

/**
 * 开始练习或考试的入参。
 *
 * 三个字段都可选、由调用场景决定传哪一个：
 *   - 小节练习：`sectionId`（+ `courseId` 便于后端校验归属）
 *   - 章节测试：`sectionId` 指向"测试"类型的目录节点
 *   - `type` 用于区分练习 / 正式考试的取题策略
 */
export interface StartExamParams {
  /** 小节（或测试节点）id */
  sectionId?: Id
  /** 类型，由后端约定 */
  type?: number
  /** 课程 id */
  courseId?: Id
}

/** 开始练习 / 考试的返回：考试记录 id + 本次题目 */
export interface StartExamResult {
  /** 考试记录 id，提交时作为 `id` 回传 */
  examId: Id
  questions: ExamQuestion[]
}

// ============================================================
//  提交答卷
// ============================================================

/** 单题作答 */
export interface ExamAnswerDetail {
  questionId: Id
  /** 答案：单选/判断传 'A' / '1'，多选按后端约定用逗号拼接 */
  answer: string
  /** 题目类型，回传原值，避免后端再查一次题库 */
  questionType: number
}

/** 提交答卷入参 */
export interface SubmitExamParams {
  /** 考试记录 id（= 取题时返回的 examId） */
  id: Id
  examDetails: ExamAnswerDetail[]
}

/** 提交答卷返回 */
export interface SubmitExamResult {
  /** 本次得分 */
  score: number
  /** 是否通过 */
  passed: boolean
}

/**
 * 兼容旧名：页面仍在 import `PostSubjectParams`（老样子是 `{recordId, examId, answers}`）。
 *
 * 形状已换成后端契约的 `SubmitExamParams`（`{id, examDetails}`）——
 * 名字保留、字段不再兼容，页面必须跟着改。
 */
export type PostSubjectParams = SubmitExamParams

// ============================================================
//  考试记录（列表 / 详情）
// ============================================================

/**
 * 考试记录列表项。
 *
 * 时间字段是 `commitTime`（交卷时间）而不是 `createTime`；
 * `duration` 为考试用时（秒）。字段都是后端组装好的展示值，页面不做二次换算。
 */
export interface ExamRecordVO {
  id: Id
  /** 考试名称 */
  examName: string
  /** 课程名称 */
  courseName: string
  /** 小节名称 */
  sectionName: string
  /** 得分 */
  score: number
  /** 总分 */
  totalScore: number
  /** 是否通过 */
  passed: boolean
  /** 用时，单位秒 */
  duration: number
  /** 交卷时间 */
  commitTime: string
  /** 考试类型 */
  examType: number
}

/**
 * 详情里的单题作答回显：比取题多了正确答案与解析。
 *
 * 字段名与后端 `ExamRecordDetailItemVO` 一一对应。
 */
export interface ExamRecordDetailItem {
  questionId: Id
  /** 题干快照 */
  questionName: string
  questionType: number
  /**
   * 选项**批阅快照**：后端 `ExamRecordDetailItemVO#options` 是 `List<String>`（字符串数组），
   * 与取题接口 `ExamQuestionVO#options` 的 `{ key, content }` **形状刻意不同** ——
   * 作答阶段要按键位渲染单选框，所以需要 key；批阅阶段是只读回显，
   * 前端按下标生成 A/B/C/D 就够了，保留题库原始快照更利于和历史数据对照。
   * 所以这里是 `string[]`，不是 `ExamOption[]`，也不要做双形状兜底。
   */
  options: string[]
  /** 我的作答 */
  answer: string
  /** 正确答案 —— 只有交卷后的详情接口才有 */
  correctAnswer: string
  /** 答案解析 —— 只有交卷后的详情接口才有 */
  analysis: string
  /** 本题得分 */
  score: number
  /** 本题是否答对 */
  isCorrect: boolean
}

/** 考试记录详情 = 列表项 + 逐题作答明细 */
export interface ExamRecordDetailVO extends ExamRecordVO {
  details: ExamRecordDetailItem[]
}

/** 考试记录分页查询参数（后端 `PageQuery`：pageNo / pageSize） */
export type ExamRecordPageQuery = PageQuery

// ============================================================
//  接口
// ============================================================

/**
 * 取题：开始一次练习 / 考试。
 *
 * 返回体不含正确答案（练习场景要防泄题），判分由 `postSubject` 的响回答复。
 */
export function getSubject(data: StartExamParams): Promise<ApiResponse<StartExamResult>> {
  return request({
    url: `${EXAM_API_PREFIX}/v2/exams`,
    method: 'post',
    data,
  })
}

/**
 * 提交答卷（同时也就是"考试详情"接口）。
 *
 * 为什么不是 `/v2/exam-records/details`：后端没有这个路径，
 * 交卷与回看详情共用 `POST /exam/v2/exams/details`，由请求体的 `id` 定位考试记录。
 */
export function postSubject(data: SubmitExamParams): Promise<ApiResponse<SubmitExamResult>> {
  return request({
    url: `${EXAM_API_PREFIX}/v2/exams/details`,
    method: 'post',
    data,
  })
}

/** 分页查询我的考试记录 */
export function getExamRecordPage(params: ExamRecordPageQuery): Promise<ApiResponse<PageDTO<ExamRecordVO>>> {
  return request({
    url: `${EXAM_API_PREFIX}/v2/exams/page`,
    method: 'get',
    params,
  })
}

/**
 * 查询考试记录详情（含正确答案与解析）。
 *
 * 注意用的是 **query 参数** `?id=`，不是路径参数 `/v2/exams/{id}`。
 */
export function getExamRecordDetail(id: Id): Promise<ApiResponse<ExamRecordDetailVO>> {
  return request({
    url: `${EXAM_API_PREFIX}/v2/exams/details`,
    method: 'get',
    params: { id },
  })
}
