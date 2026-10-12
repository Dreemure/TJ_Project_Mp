import type { PlaceOrderResultVO } from './order'
import type { ExamRecordDetailVO, ExamRecordVO } from './subject'
import type { ApiResponse, Id, PageDTO, PageQuery } from './types'
/**
 * 门户主流程接口（课程分类 / 搜索 / 学习 / 优惠券 / 考试记录 / 积分签到）。
 *
 * 这个文件为什么这么大：它是早期"一个文件装下所有首页与个人中心接口"的产物，
 * 本轮**按后端真实 VO/DTO 逐个对齐**，不再保留猜测字段。改动集中在四类：
 *   1. 分页接口（课程搜索、我的课表、我的计划、我的优惠券、考试记录）后端返回
 *      `PageDTO<T>`，老前端声明成数组或 `{list,total}` 的松散结构；
 *   2. 查询参数后端统一是 `pageNo` / `pageSize`（`PageQuery`），不是 `page`；
 *   3. 部分接口真实返回是**单个对象**（我在学的课程、积分榜），老前端当数组用；
 *   4. 老前端指向的若干路径后端根本不存在（`/learning/v2/plans`、`/exam/v2/exam-records`），已删除。
 *
 * 类型命名规则：以后端 VO/DTO 名为准（`XxxVO` / `XxxDTO`）；
 * 少数页面仍在 import 的旧名用 `export type 旧名 = 新名` 保留，形状完全一致。
 */
import request from '@/utils/request'
import {
  COURSE_API_PREFIX,
  EXAM_API_PREFIX,
  LEARNING_API_PREFIX,
  MEDIA_API_PREFIX,
  PROMOTION_API_PREFIX,
  SEARCH_API_PREFIX,
  TRADE_API_PREFIX,
} from './prefix'

// `@/api/types` 的 CategoryNode 与后端 SimpleCategoryVO 同形，分类接口直接复用
export type { CategoryNode } from './types'

/** 考试记录类型由 `@/api/subject` 统一定义（考试契约集中在那个文件） */
export type { ExamRecordDetailVO, ExamRecordVO }

// ============================================================
//  课程分类 / 课程列表 / 课程搜索
// ============================================================

/**
 * 课程分类节点，对应后端 `SimpleCategoryVO`。
 *
 * `getClassCategorys` 返回的是三级分类**树**（靠 `children` 挂子级），
 * 另外带 `level`（层级）与 `parentId`（父分类），页面按需取用。
 */
export interface CourseCategory {
  id: Id
  name: string
  /** 子分类；叶子节点没有该字段 */
  children?: CourseCategory[]
  /** 层级：1 / 2 / 3 */
  level?: number
  parentId?: Id
}

/**
 * 课程列表项，对应后端 `CourseVO`（tj-search 的 ES 搜索结果）。
 *
 * 字段名易错点：价格是 `price`（单位分）、封面是 `coverUrl`（不是 `cover`）、
 * 老师是 `teacher`（后端已把 id 换成姓名）+ `icon`、时长是 `duration`（秒）。
 */
export interface CourseVO {
  id: Id
  name: string
  /** 课程价格，单位分 */
  price?: number
  /** 老师姓名 */
  teacher?: string
  /** 老师头像 */
  icon?: string
  /** 课程时长，单位秒 */
  duration?: number
  /** 课程封面 url */
  coverUrl?: string
  /** 课程章节数量 */
  sections?: number
  /** 报名人数（销量） */
  sold?: number
}

/** 兼容旧名：页面仍在 import `CourseItem`，形状与 `CourseVO` 完全一致 */
export type CourseItem = CourseVO

/** 课程搜索参数，对应后端 `CoursePageQuery` */
export interface CoursePageQuery extends PageQuery {
  /** 搜索关键字 */
  keyword?: string
  /** 一级分类 id */
  categoryIdLv1?: Id
  categoryIdLv2?: Id
  categoryIdLv3?: Id
  /** 售卖模式：true 免费 / false 收费 */
  free?: boolean
  /** 1 待上架 2 已上架 3 已下架 4 已完结（后端不参与 ES 过滤） */
  status?: number
  /** 1 录播 / 2 直播 */
  type?: number
}

// 课程分类（三级树）
export function getClassCategorys(params?: {
  /** 是否管理员视角 */
  admin?: boolean
}): Promise<ApiResponse<CourseCategory[]>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/categorys/all`,
    method: 'get',
    params,
  })
}

// 获取课程推荐接口：type 取 best（精品好课）/ new（新课）/ free（精品公开课）
export function getRecommendClassList(type: string | number): Promise<ApiResponse<CourseVO[]>> {
  return request({
    url: `${SEARCH_API_PREFIX}/v2/recommend/${type}`,
    method: 'get',
  })
}

// 获取课程列表 - 按二级分类 id 查询对应的课程（倒序，TopN）
export function getClassList(id: Id): Promise<ApiResponse<CourseVO[]>> {
  return request({
    url: `${SEARCH_API_PREFIX}/v2/interests/${id}/courses`,
    method: 'get',
  })
}

/** 课程搜索（分页 + 关键字高亮） */
export function classSeach(params: CoursePageQuery): Promise<ApiResponse<PageDTO<CourseVO>>> {
  return request({
    url: `${SEARCH_API_PREFIX}/v2/courses/portal`,
    method: 'get',
    params,
  })
}

// ============================================================
//  学习相关（课程目录 / 课表 / 学习计划 / 学习记录）
// ============================================================

/**
 * 课表条目，对应后端 `LearningLessonVO`。
 *
 * 字段名易错点：封面是 `courseCoverUrl`（不是 `cover`）、
 * 进度看 `learnedSections` / `sections`（不是 `progress` 百分比）、
 * 最近学习的小节由 `latestSectionName` / `latestSectionIndex` 给出。
 */
export interface LearningLessonVO {
  /** 课表 id（不是课程 id） */
  id: Id
  courseId: Id
  courseName: string
  courseCoverUrl?: string
  /** 课程章节数量 */
  sections?: number
  /** 课程状态：0 未学习 1 学习中 2 已学完 3 已失效 */
  status?: number
  /** 已学习章节数 */
  learnedSections?: number
  /** 已报名课程数 */
  courseAmount?: number
  /** 课程购买时间 */
  createTime?: string
  /** 课程过期时间；缺失代表永久有效 */
  expireTime?: string
  /** 计划的学习频率（每周几节） */
  weekFreq?: number
  /** 计划状态：0 没有计划，1 计划进行中 */
  planStatus?: number
  /** 最近学习的小节名 */
  latestSectionName?: string
  /** 最近学习的小节编号 */
  latestSectionIndex?: number
}

/** 兼容旧名：页面仍在 import `Lesson`，形状与 `LearningLessonVO` 完全一致 */
export type Lesson = LearningLessonVO

/** 小节，对应后端 `CourseAndSectionVO` 里的 `SectionVO` */
export interface SectionVO {
  id: Id
  name: string
  /** 小节序号 */
  index?: number
  /** 类型：2 视频（小节），3 考试 */
  type?: number
  /** 视频总时长，单位秒 */
  mediaDuration?: number
  mediaId?: Id
  /** 是否支持免费试看 */
  trailer?: boolean
  /** 题目数量 */
  subjectNum?: number
  /** 是否包含小节测试 */
  hasTest?: boolean
  /** 当前观看时长，单位秒 */
  moment?: number
  /** 是否学完 */
  finished?: boolean
}

/** 章，对应后端 `ChapterVO` */
export interface ChapterVO {
  id: Id
  name: string
  /** 章序号 */
  index?: number
  /** 本章视频总时长，单位秒 */
  mediaDuration?: number
  sections?: SectionVO[]
}

/**
 * 课程 + 目录 + 学习进度，对应后端 `CourseAndSectionVO`。
 *
 * 这是 `/course/v2/courses/{id}/catalogs` 的真实返回 —— 老前端声明成
 * `CourseCatalog[]`（数组）是错的，页面拿到的是**一个对象**，
 * 目录在 `chapters[].sections[]` 里。
 */
export interface CourseAndSectionVO {
  id: Id
  name: string
  coverUrl?: string
  /** 课程章节数量 */
  sections?: number
  teacherIcon?: string
  teacherName?: string
  /** 课表 id */
  lessonId?: Id
  /** 正在学习的小节 id */
  latestSectionId?: Id
  chapters?: ChapterVO[]
}

/**
 * 学习计划条目，对应后端 `LearningPlanVO`。
 *
 * 注意 `id` 是课表 id（与 `LearningLessonVO.id` 同源），不是计划表主键。
 */
export interface LearningPlanVO {
  id: Id
  courseId: Id
  courseName: string
  /** 每周计划学习章节数 */
  weekFreq?: number
  sections?: number
  /** 本周已学习章节数 */
  weekLearnedSections?: number
  learnedSections?: number
  latestLearnTime?: string
}

/**
 * 学习计划分页结果，对应后端 `LearningPlanPageVO`。
 *
 * 它继承 `PageDTO<LearningPlanVO>` 并追加三个本周统计字段，
 * 所以既是分页结构、又带汇总信息，页面不要只取 list。
 */
export interface LearningPlanPageVO extends PageDTO<LearningPlanVO> {
  /** 本周积分值 */
  weekPoints?: number
  /** 本周完成的计划数量 */
  weekFinished?: number
  /** 总的计划学习数量 */
  weekTotalPlan?: number
}

/**
 * 创建 / 修改学习计划入参，对应后端 `LearningPlanDTO`。
 *
 * 只有 `courseId` 与 `freq`（每周频率，1-50）：**没有** `name`，也没有课程 id 数组，
 * 一次只能给一门课建计划。
 */
export interface LearningPlanDTO {
  /** 课表（课程）id */
  courseId: Id
  /** 每周学习频率，1-50 */
  freq: number
}

/** 学习记录提交表单，对应后端 `LearningRecordFormDTO` */
export interface LearningRecordFormDTO {
  /** 小节类型：1 视频，2 考试 */
  sectionType?: number
  /** 课表 id */
  lessonId: Id
  /** 小节 id */
  sectionId: Id
  /** 视频总时长，单位秒 */
  duration?: number
  /** 当前观看时长，单位秒，第一次提交填 0 */
  moment?: number
  /** 提交时间 */
  commitTime?: string
}

/** 学习记录条目（`LearningLessonDTO.records`），对应后端 `LearningRecordDTO` */
export interface LearningRecordDTO {
  id?: Id
  lessonId?: Id
  sectionId?: Id
  /** 小节类型：1 视频，2 考试 */
  sectionType?: number
  /** 已观看时长，单位秒 */
  moment?: number
  duration?: number
  finished?: boolean
  commitTime?: string
}

/** 指定课程的完整学习记录，对应后端 `LearningLessonDTO` */
export interface LearningLessonDTO {
  /** 课表 id */
  id?: Id
  /** 最近学习的小节 id */
  latestSectionId?: Id
  records?: LearningRecordDTO[]
}

// 查询当前用户学习的指定课程信息；后端查不到时返回 null（页面据此判断"未购买"）
export function getCourseLearning(courseId: Id): Promise<ApiResponse<LearningLessonVO | null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/lessons/${courseId}`,
    method: 'get',
  })
}

// 查询我的课表（分页）
export function getMylessons(params?: PageQuery): Promise<ApiResponse<PageDTO<LearningLessonVO>>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/lessons/page`,
    method: 'get',
    params,
  })
}

// 查询我正在学习的课程：后端返回**单个对象**（没有在学课程时字段为空），不是数组
export function getMyLearning(): Promise<ApiResponse<LearningLessonVO>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/lessons/now`,
    method: 'get',
  })
}

// 查询我的学习计划（分页 + 本周统计）
export function getMyPlan(params?: PageQuery): Promise<ApiResponse<LearningPlanPageVO>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/lessons/plans`,
    method: 'get',
    params,
  })
}

// 创建 / 修改学习计划（后端返回 void）
export function creatPlans(params: LearningPlanDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/lessons/plans`,
    method: 'post',
    data: params,
  })
}

// 将指定课程从我的课表移除
export function delMyClass(courseId: Id): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/lessons/${courseId}`,
    method: 'delete',
  })
}

// 课程目录 + 学习进度（课程详情/播放页用）
export function getLearningClassDetails(id: Id): Promise<ApiResponse<CourseAndSectionVO>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/courses/${id}/catalogs`,
    method: 'get',
  })
}

// 查询指定课程的学习记录（后端按 courseId 查，不是 lessonId）
export function getLearningRecordByCourse(courseId: Id): Promise<ApiResponse<LearningLessonDTO>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/learning-records/course/${courseId}`,
    method: 'get',
  })
}

// 提交学习记录（学习小节时上报播放进度）
export function addPlayLog(params: LearningRecordFormDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/learning-records`,
    method: 'post',
    data: params,
  })
}

// 免费课报名：真实路径在 tj-trade，返回的是下单结果（不是 void）
export function signUp(courseId: Id): Promise<ApiResponse<PlaceOrderResultVO>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/orders/freeCourse/${courseId}`,
    method: 'post',
  })
}

// ============================================================
//  兴趣接口（tj-search）
// ============================================================

/** 兴趣分类，对应后端 `CategoryBasicDTO`：只有 id / name / parentId */
export interface CategoryBasicDTO {
  id: Id
  name: string
  /** 父分类 id（兴趣都是二级分类） */
  parentId?: Id
}

/** 兼容旧名：页面仍在 import `Interest`，形状与 `CategoryBasicDTO` 一致 */
export type Interest = CategoryBasicDTO

// 查询我的兴趣爱好
export function getInterests(): Promise<ApiResponse<CategoryBasicDTO[]>> {
  return request({
    url: `${SEARCH_API_PREFIX}/v2/interests`,
    method: 'get',
  })
}

/**
 * 新增（覆盖）我的兴趣爱好。
 *
 * 后端用的是 `@RequestParam List<Long> interestedIds`（**query 参数**），不是请求体；
 * 这里把数组拼成逗号分隔的单个值 —— axios 默认会序列化成 `interestedIds[]=1`，参数名对不上。
 *
 * 传空数组表示清空兴趣。
 */
export function setInterests(interestedIds: Id[]): Promise<ApiResponse<null>> {
  return request({
    url: `${SEARCH_API_PREFIX}/v2/interests`,
    method: 'post',
    params: { interestedIds: interestedIds.join(',') },
  })
}

// ============================================================
//  媒资播放签名（tj-media）
// ============================================================

/**
 * 播放签名，对应后端 `VideoPlayVO`。
 *
 * 三个字段的用途：`fileId` 是视频唯一标识；
 * `signature` 是形如 `auth_key=xxx` 的鉴权串（自行拼 URL 时用）；
 * `mediaUrl` 是**已经带好鉴权参数的完整地址**，前端直接用即可（推荐）。
 */
export interface VideoPlayVO {
  fileId?: string
  signature?: string
  mediaUrl?: string
}

// 获取播放视频的授权签名（按小节 id）
export function getMediasSignature(params: { sectionId: Id }): Promise<ApiResponse<VideoPlayVO>> {
  return request({
    url: `${MEDIA_API_PREFIX}/v2/medias/signature/play`,
    method: 'get',
    params,
  })
}

// ============================================================
//  优惠券（tj-promotion）
// ============================================================

/**
 * 优惠券，对应后端 `CouponVO`（用户端视角）。
 *
 * `available` / `received` 是后端按**当前登录用户**算好的：
 * available=还能领，received=手里还有未使用的券 —— 页面不要自己根据库存判断。
 * 金额单位都是分；打折券的 `discountValue` 是折扣值（80 表示 8 折）。
 */
export interface CouponVO {
  id: Id
  name?: string
  /** 是否限定使用范围 */
  specific?: boolean
  /** 1 每满减 2 折扣 3 无门槛 4 满减 */
  discountType: number
  /** 折扣门槛（分），0 代表无门槛 */
  thresholdAmount: number
  /** 折扣值：满减填抵扣金额（分），打折填折扣值（80 → 8 折） */
  discountValue: number
  /** 最大优惠金额（分） */
  maxDiscountAmount: number
  /** 有效天数 */
  termDays?: number
  /** 使用有效期结束时间 */
  termEndTime?: string
  /** 是否可以领取 */
  available?: boolean
  /** 是否可以使用（手里还有未使用的券） */
  received?: boolean
}

/** 兼容旧名：页面仍在 import `Coupon`，形状与 `CouponVO` 完全一致 */
export type Coupon = CouponVO

/** 我的优惠券查询参数，对应后端 `UserCouponQuery`（status 必填） */
export interface UserCouponQuery extends PageQuery {
  /** 1 未使用，2 已使用，3 已过期 */
  status: number
}

// 折扣类型枚举（与后端 DiscountType 一致）
const PER_PRICE_DISCOUNT = 1
const RATE_DISCOUNT = 2
const NO_THRESHOLD = 3
const PRICE_DISCOUNT = 4

/** 格式化优惠券规则文案（后端不返回规则文案，由面额拼出来） */
export function formatRule(d: Pick<CouponVO, 'discountType' | 'thresholdAmount' | 'discountValue' | 'maxDiscountAmount'>): string {
  let rule = ''
  switch (d.discountType) {
    case PER_PRICE_DISCOUNT:
      rule = `每满${d.thresholdAmount / 100}元减${d.discountValue / 100}元，不超过${d.maxDiscountAmount / 100}元`
      break
    case PRICE_DISCOUNT:
      rule = `满${d.thresholdAmount / 100}元减${d.discountValue / 100}元`
      break
    case NO_THRESHOLD:
      rule = `无门槛抵扣${d.discountValue / 100}元`
      break
    case RATE_DISCOUNT:
      rule = `满${d.thresholdAmount / 100}元打${d.discountValue / 10}折，不超过${d.maxDiscountAmount / 100}元`
      break
  }
  return rule
}

/**
 * 查询发放中的优惠券列表（可领券）。
 *
 * 后端这个接口**不接收任何参数**（`queryIssuingCoupons()`），
 * 老前端传 `{status}` 之类的 query 会被直接忽略 —— 所以这里也不声明参数。
 */
export function getCollectableCoupon(): Promise<ApiResponse<CouponVO[]>> {
  return request({
    url: `${PROMOTION_API_PREFIX}/v2/coupons/list`,
    method: 'get',
  })
}

// 我的优惠券（分页；status 必填：1 未使用 / 2 已使用 / 3 已过期）
export function getMyCoupon(params: UserCouponQuery): Promise<ApiResponse<PageDTO<CouponVO>>> {
  return request({
    url: `${PROMOTION_API_PREFIX}/v2/user-coupons/page`,
    method: 'get',
    params,
  })
}

/** 领券入参（券 id 走路径参数） */
export interface ReceiveCouponParams {
  id: Id
}

/** 兑换码入参（兑换码走路径参数） */
export interface ExchangeCouponParams {
  code: string
}

// 领取优惠券（`POST /promotion/v2/user-coupons/{couponId}/receive`）
export function getCoupon(params: ReceiveCouponParams): Promise<ApiResponse<null>> {
  return request({
    url: `${PROMOTION_API_PREFIX}/v2/user-coupons/${params.id}/receive`,
    method: 'post',
  })
}

// 兑换码兑换优惠券（`POST /promotion/v2/user-coupons/{code}/exchange`）
export function exchangeCoupon(params: ExchangeCouponParams): Promise<ApiResponse<null>> {
  return request({
    url: `${PROMOTION_API_PREFIX}/v2/user-coupons/${params.code}/exchange`,
    method: 'post',
  })
}

// ============================================================
//  考试记录（tj-exam）—— 契约细节见 `@/api/subject`
// ============================================================

/**
 * 分页查询我的考试记录。
 *
 * 返回的是 `PageDTO<ExamRecordVO>`；页面渲染所需字段（课程名、小节名、总分、
 * 是否通过、用时、交卷时间）都在 `ExamRecordVO` 里，不需要再查详情。
 */
export function getExamList(params: PageQuery): Promise<ApiResponse<PageDTO<ExamRecordVO>>> {
  return request({
    url: `${EXAM_API_PREFIX}/v2/exams/page`,
    method: 'get',
    params,
  })
}

/**
 * 查询考试记录详情（含逐题作答、正确答案与解析）。
 *
 * 路径是 `GET /exam/v2/exams/details?id=`：老前端的 `/v2/exams/{id}` 后端不存在，
 * 而且**交卷接口与详情接口是同一个路径**（见 `@/api/subject` 的 `postSubject`）。
 */
export function getExamDetails(id: Id): Promise<ApiResponse<ExamRecordDetailVO>> {
  return request({
    url: `${EXAM_API_PREFIX}/v2/exams/details`,
    method: 'get',
    params: { id },
  })
}

// ============================================================
//  积分 / 签到 / 榜单（tj-learning）
// ============================================================

/**
 * 签到结果，对应后端 `SignResultVO`。
 *
 * 后端**没有** `points` 字段：本次得分是 `signPoints`（默认 1 分），
 * 连续签到奖励另算在 `rewardPoints`（7 天 10 分、14 天 20 分、28 天 40 分）。
 */
export interface SignResultVO {
  /** 连续签到天数 */
  signDays?: number
  /** 本次签到得分，默认 1 */
  signPoints?: number
  /** 连续签到奖励积分 */
  rewardPoints?: number
}

/**
 * 签到记录，对应后端 `querySignRecords()` 的 `Byte[]`。
 *
 * 后端返回的是**本月每天的签到位图**（数组下标 = 日期 - 1，值 0/1），不是对象数组；
 * 老前端的 `SignRecord`（{id, points, date}）是凭想象写的，已删除。
 */
export type SignRecordBits = number[]

/** 签到记录的语义化别名（值含义：1 已签到 / 0 未签到） */
export type SignRecord = SignRecordBits

/**
 * 每日积分统计，对应后端 `PointsStatisticsVO`。
 *
 * `type` 是获取积分的方式描述（如"学习""签到"），
 * `points` 是今日已获取，`maxPoints` 是单日上限 —— 页面做进度条直接用这三个字段。
 */
export interface PointsStatisticsVO {
  /** 获取积分方式 */
  type?: string
  /** 今日已获取积分值 */
  points?: number
  /** 单日积分上限 */
  maxPoints?: number
}

/** 榜单条目，对应后端 `PointsBoardItemVO` */
export interface PointsBoardItemVO {
  points?: number
  rank?: number
  name?: string
}

/** 积分榜单汇总，对应后端 `PointsBoardVO`（单个对象，不是数组） */
export interface PointsBoardVO {
  /** 我的排名 */
  rank?: number
  /** 我的积分 */
  points?: number
  /** 前 100 名 */
  boardList?: PointsBoardItemVO[]
}

/** 赛季信息，对应后端 `PointsBoardSeasonVO` */
export interface PointsBoardSeasonVO {
  /** 赛季 id（1 就是第 1 赛季） */
  id: Id
  name: string
  /** 赛季开始日期 */
  beginTime?: string
  /** 赛季结束日期 */
  endTime?: string
}

/** 榜单查询参数，对应后端 `PointsBoardQuery` */
export interface PointsBoardQuery extends PageQuery {
  /** 赛季 id；为 null / 0 表示查当前赛季（id 可能是雪花号，所以用 Id） */
  season?: Id
}

// 签到打卡，返回连续天数与本次得分（后端不接受请求体）
export function pointsSign(): Promise<ApiResponse<SignResultVO>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/sign-records`,
    method: 'post',
  })
}

// 查询本月签到记录（每天一个 0/1 的位图数组）
export function getSignRecords(): Promise<ApiResponse<SignRecordBits>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/sign-records`,
    method: 'get',
  })
}

// 查询我的今日积分（后端返回**列表**，每项是一种获取方式的统计）
export function getTodayPoints(): Promise<ApiResponse<PointsStatisticsVO[]>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/points/today`,
    method: 'get',
  })
}

// 分页查询指定赛季的积分排行榜（返回榜单汇总对象）
export function getSeasons(params?: PointsBoardQuery): Promise<ApiResponse<PointsBoardVO>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/boards`,
    method: 'get',
    params,
  })
}

// 查询赛季信息列表（下拉选项；后端不接受参数）
export function getSelectOptions(): Promise<ApiResponse<PointsBoardSeasonVO[]>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/boards/seasons/list`,
    method: 'get',
  })
}
