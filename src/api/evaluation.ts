import type { ApiResponse, Id, PageDTO } from './types'

/**
 * 课程评价接口（对应后端 tj-course 的 `CourseEvaluationController`）。
 *
 * 网关路由：`/course/v2/evaluations/**` → course-service 收 `/v2/evaluations/**`。
 *
 * 为什么单独一个文件而不是塞进 `class.ts`：评价是**独立的一小块业务**
 * （提交 / 分页 / 汇总 / 查我的），有自己的 DTO 与校验规则；
 * 而 `class.ts` 已经承担了课程列表、分类、搜索等一大摊，再混进来会更难找。
 */
import request from '@/utils/request'
import { COURSE_API_PREFIX } from './prefix'

/** 提交/修改评价的表单，对应后端 `CourseEvaluationFormDTO` */
export interface CourseEvaluationFormDTO {
  /** 课程id */
  courseId: Id
  /** 评分：1-5 星（后端 `@Min(1) @Max(5)`） */
  score: number
  /** 评价内容，可为空（只打分不写评语是允许的） */
  content?: string
  /** 是否匿名：true 时列表里不显示昵称与头像 */
  anonymous?: boolean
}

/**
 * 课程评价（出参），对应后端 `CourseEvaluationVO`。
 *
 * ⚠️ **匿名评价不会带 `userName` / `userIcon`**，而且后端**连 `userId` 都不返回** ——
 * 那是刻意的：带上 id 就能反查用户，匿名就形同虚设。所以前端不要试图"用 id 去查昵称"。
 */
export interface CourseEvaluationVO {
  id: Id
  courseId: Id
  /** 评分：1-5 星 */
  score: number
  content?: string
  anonymous?: boolean
  /** 评价人昵称；匿名评价为 undefined */
  userName?: string
  /** 评价人头像；匿名评价为 undefined */
  userIcon?: string
  createTime?: string
}

/** 评价汇总，对应后端 `CourseEvaluationSummaryVO` */
export interface CourseEvaluationSummaryVO {
  courseId: Id
  /** 平均分（保留 1 位小数），无评价时为 0 */
  avgScore: number
  /** 评价总数 */
  total: number
  /** 好评率（4-5 星占比），百分比整数 */
  goodRate: number
}

/** 分页查询参数（课程id 必传） */
export interface CourseEvaluationPageParams {
  courseId: Id
  pageNo?: number
  pageSize?: number
}

/**
 * 提交或修改评价。
 *
 * 后端语义是 **upsert**：同一用户对同一课程只有一条评价，重复提交即"改评价"
 * （表上有唯一键 `uk_user_course` 兜底），所以前端不需要区分"新建"与"编辑"两个接口。
 */
export function saveEvaluation(data: CourseEvaluationFormDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/evaluations`,
    method: 'post',
    data,
  })
}

/** 分页查询某门课的评价（公开接口，未登录也能看） */
export function getEvaluationPage(params: CourseEvaluationPageParams): Promise<ApiResponse<PageDTO<CourseEvaluationVO>>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/evaluations/page`,
    method: 'get',
    params,
  })
}

/** 查询某门课的评价汇总（平均分 / 总数 / 好评率，由后端聚合，不受分页影响） */
export function getEvaluationSummary(courseId: Id): Promise<ApiResponse<CourseEvaluationSummaryVO>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/evaluations/summary`,
    method: 'get',
    params: { courseId },
  })
}

/**
 * 查询当前登录用户对某门课的评价。
 *
 * 返回 `data` 为 `null` 表示"没评价过"（或未登录）—— 这是**正常状态**，不是错误，
 * 前端据此决定按钮显示"评价课程"还是"修改评价"、以及要不要回填表单。
 */
export function getMyEvaluation(courseId: Id): Promise<ApiResponse<CourseEvaluationVO | null>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/evaluations/mine`,
    method: 'get',
    params: { courseId },
  })
}
