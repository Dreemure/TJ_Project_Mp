import type { ApiResponse, Id, PageDTO, PageQuery } from './types'
/**
 * 课程详情页 / 互动问答相关接口。
 *
 * 为什么问答列表的返回类型从数组改成了 `PageDTO<T>`：
 *   后端 `InteractionQuestionController#queryQuestionPage` 与
 *   `InteractionReplyController#queryReplyPage` 返回的都是 `PageDTO<...>`，
 *   老前端声明成数组是历史猜测。继续写数组会让页面在运行时读到 `undefined.length`。
 *
 * 为什么点赞（`putLiked`）虽然长在这个文件里、却打到 `/remark` 前缀：
 *   点赞属于 tj-remark 服务（`POST /remark/v2/likes`），后端**没有**
 *   `/learning/v2/...` 的点赞接口。tj-learning 只是通过 SDK 读点赞状态。
 */
import request from '@/utils/request'
import { COURSE_API_PREFIX, LEARNING_API_PREFIX, REMARK_API_PREFIX } from './prefix'

// ============================================================
//  课程详情（tj-course）
// ============================================================

/**
 * 课程基本信息，对应后端 `CourseBaseInfoVO`。
 *
 * 注意字段名：封面是 `coverUrl`（不是 `cover`）、课程介绍是 `introduce`（不是 `description`）、
 * 价格是 `price`（单位分）。分类是 `firstCateId / secondCateId / thirdCateId` 三级平铺，
 * 名称由后端拼好放在 `cateNames` 里。
 */
export interface CourseBaseInfo {
  id: Id
  name: string
  coverUrl?: string
  introduce?: string
  detail?: string
  /** 价格，单位分 */
  price?: number
  /** 是否免费 */
  free?: boolean
  /** 三级分类 id */
  firstCateId?: Id
  secondCateId?: Id
  thirdCateId?: Id
  /** 分类名称，中间用 / 隔开 */
  cateNames?: string
  /** 课时总数量（去掉章与测试） */
  cataTotalNum?: number
  /** 报名人数 */
  enrollNum?: number
  /** 学习人数 */
  studyNum?: number
  /** 课程评分 */
  coureScore?: number
  score?: number
  /** 有效期（天） */
  validDuration?: number
  purchaseStartTime?: string
  purchaseEndTime?: string
  createTime?: string
  updateTime?: string
  /** 课程状态：1 待上架 2 已上架 3 下架 4 已完结 */
  status?: number
  /** 编辑步骤：1 基本信息 2 目录 3 视频 4 题目 5 老师 */
  step?: number
}

/**
 * 课程老师，对应后端 `CourseTeacherVO`。
 *
 * 头像字段是 `icon`（不是 `avatar`），职位是 `job`（不是 `title`）。
 */
export interface CourseTeacher {
  /** 老师课程关系 id */
  id: Id
  name: string
  icon?: string
  /** 形象照 */
  photo?: string
  introduce?: string
  /** 职位 */
  job?: string
  /** 用户端是否显示 */
  isShow?: boolean
}

/**
 * 课程目录节点，对应后端 `CataVO`（章 / 节 / 测试共用一套结构）。
 *
 * `type` 决定这是章还是节：1 章、2 节、3 测试；只有章才有 `sections`。
 * 子节点集合叫 `sections`（不是 `children`），与后端一致。
 */
export interface CourseCatalog {
  id: Id
  name: string
  /** 同级序号 */
  index?: number
  /** 目录类型：1 章，2 节，3 测试 */
  type?: number
  /** 章下的节与测试 */
  sections?: CourseCatalog[]
  /** 课程总时长，单位秒 */
  mediaDuration?: number
  /** 媒资名称 */
  mediaName?: string
  mediaId?: Id
  /** 是否支持免费试看 */
  trailer?: boolean
  /** 题目数量 */
  subjectNum?: number
  /** 题目总分 */
  totalScore?: number
  canUpdate?: boolean
}

/**
 * 目录简单信息，对应后端 `CataSimpleInfoVO`。
 *
 * 这是"问答 / 笔记下拉选择章节"用的扁平列表：只有 id、名称与序号，
 * **没有** `catalogId`（老前端猜的字段）。序号有三层含义：
 * `index` 是展示用字符串（如 "1-1"）、`cIndex` 是节内数字序号、`chapterIndex` 是章序号。
 */
export interface CataSimpleInfoVO {
  id: Id
  name: string
  /** 展示用序号，形如 "1-1" */
  index?: string
  /** 数字序号（不含章序号） */
  cIndex?: number
  /** 章序号 */
  chapterIndex?: number
}

// 课程分类 - 查询课程基本信息
export function getClassDetails(id: Id): Promise<ApiResponse<CourseBaseInfo>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/courses/baseInfo/${id}`,
    method: 'get',
  })
}

// 查询课程老师
export function getClassTeachers(id: Id): Promise<ApiResponse<CourseTeacher[]>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/courses/teachers/${id}`,
    method: 'get',
  })
}

// 查询课程目录（章 / 节 / 测试）
export function getClassList(id: Id): Promise<ApiResponse<CourseCatalog[]>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/courses/catas/${id}`,
    method: 'get',
  })
}

// 获取课程章节 - 下拉数据展示（与 getClassList 同源，语义化别名）
export function getClassCourses(id: Id): Promise<ApiResponse<CourseCatalog[]>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/courses/catas/${id}`,
    method: 'get',
  })
}

// 获取课程小节 - 问答 / 笔记详情使用（扁平列表，带序号）
export function getClassChapter(id: Id): Promise<ApiResponse<CataSimpleInfoVO[]>> {
  return request({
    url: `${COURSE_API_PREFIX}/v2/courses/catas/index/list/${id}`,
    method: 'get',
  })
}

// ============================================================
//  互动问答（tj-learning）
// ============================================================

/**
 * 互动问题，对应后端 `QuestionVO`。
 *
 * 提问正文叫 `description`（老前端的 `content` 是错的），
 * 作者信息是 `userId / userName / userIcon`，最近一条回答由后端拼在
 * `latestReplyContent / latestReplyUser` 里，列表页不需要再查一次回答。
 */
export interface Question {
  id: Id
  title: string
  /** 问题描述 */
  description?: string
  /** 回答数量，0 表示没有回答 */
  answerTimes?: number
  createTime?: string
  /** 是否匿名提问 */
  anonymity?: boolean
  /** 提问者 id */
  userId?: Id
  userName?: string
  userIcon?: string
  latestReplyContent?: string
  latestReplyUser?: string
}

/** 问答列表查询参数，对应后端 `QuestionPageQuery` */
export interface QuestionPageQuery extends PageQuery {
  courseId?: Id
  /** 小节 id */
  sectionId?: Id
  /** 是否只查询我的问题 */
  onlyMine?: boolean
}

/**
 * 新增 / 编辑提问的表单，对应后端 `QuestionFormDTO`。
 *
 * 注意：**没有** `content`，正文是 `description`；章节维度是
 * `chapterId`（章）+ `sectionId`（小节），老前端的 `catalogId` 不存在。
 */
export interface QuestionFormDTO {
  courseId: Id
  /** 章 id */
  chapterId: Id
  /** 小节 id */
  sectionId: Id
  title: string
  /** 问题描述 */
  description: string
  /** 是否匿名提问 */
  anonymity?: boolean
}

/** 编辑提问：表单字段同上，另外必须带 id（后端从路径取 id） */
export interface PutQuestionParams extends QuestionFormDTO {
  id: Id
}

/** 兼容旧名：新增提问的参数就是 `QuestionFormDTO`（页面仍在 import 这个名字） */
export type PostQuestionParams = QuestionFormDTO

/**
 * 回答 / 评论，对应后端 `ReplyVO`。
 *
 * 点赞状态与数量由后端带出来（`liked` / `likedTimes`），
 * `userType` 用于区分学员（2）与老师（其它）。
 */
export interface Reply {
  id: Id
  content: string
  anonymity?: boolean
  hidden?: boolean
  /** 该回答下的评论数量 */
  replyTimes?: number
  createTime?: string
  /** 回复者 id */
  userId?: Id
  userName?: string
  userIcon?: string
  /** 回复者类型：2 学员，其它为老师 */
  userType?: number
  /** 当前用户是否点过赞 */
  liked?: boolean
  likedTimes?: number
  /** 被回复的目标用户昵称 */
  targetUserName?: string
}

/** 回答 / 评论列表查询参数，对应后端 `ReplyPageQuery` */
export interface ReplyPageQuery extends PageQuery {
  /** 问题 id：按问题查回答 */
  questionId?: Id
  /** 回答 id：按回答查评论 */
  answerId?: Id
}

/** 新增回答，对应后端 `ReplyDTO` */
export interface PostAnswerParams {
  questionId: Id
  content: string
  anonymity?: boolean
  /** 上级回答 id（评论时传） */
  answerId?: Id
  /** 目标回复 id（回复某人时传） */
  targetReplyId?: Id
  /** 目标用户 id（回复某人时传） */
  targetUserId?: Id
  /** 是否学生提交，后端默认 true */
  isStudent?: boolean
}

/**
 * 点赞业务类型。
 *
 * ⚠️ **真相源在后端 SDK**：`tj-microservice-sdk` 的
 * `com.tjxt.tjmicroservice.Constants.LikeBizType`（`QA` / `NOTE` / `COURSE`）。
 * 前端这份是它的**镜像**，取值必须逐字一致 —— 拼错（大小写、空格）不会报错，
 * 只会静默地「写进去、查不到」：后端用它拼 Redis 的点赞 key
 * （`likes:set:biz:type:{bizType}:{bizId}`），拼错就写到另一个桶里。
 *
 * 改这里时必须同步改 SDK 的 `LikeBizType`，反之亦然。
 */
export const LIKE_BIZ_TYPE = {
  /** 笔记 */
  NOTE: 'NOTE',
  /** 问答（问题与回答共用） */
  QA: 'QA',
} as const

export type LikeBizType = (typeof LIKE_BIZ_TYPE)[keyof typeof LIKE_BIZ_TYPE]

/**
 * 点赞 / 取消点赞请求体，对应后端 `LikeRecordFormDTO`。
 *
 * 三个字段都必填（后端标了 `@NotNull`），`liked=false` 表示取消点赞。
 */
export interface PutLikedParams {
  /** 业务 id：笔记 id、问题 id 或回答 id */
  bizId: Id
  /** 业务类型 */
  bizType: LikeBizType
  /** true 点赞；false 取消点赞 */
  liked: boolean
}

// 获取问答列表-分页
export function getAskList(params: QuestionPageQuery): Promise<ApiResponse<PageDTO<Question>>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/questions/page`,
    method: 'get',
    params,
  })
}

// 新增提问（后端返回 void）
export function postQuestions(params: QuestionFormDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/questions`,
    method: 'post',
    data: params,
  })
}

// 获取问题详情
export function getQuestionsDetails(id: Id): Promise<ApiResponse<Question>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/questions/${id}`,
    method: 'get',
  })
}

// 编辑提问：id 走路径，请求体就是 QuestionFormDTO（后端会用路径 id 覆盖 body.id）
export function putQuestions(params: PutQuestionParams): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/questions/${params.id}`,
    method: 'put',
    data: params,
  })
}

// 删除提问
export function delQuestions(id: Id): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/questions/${id}`,
    method: 'delete',
  })
}

// 回复 / 评论（后端返回 void）
export function postAnswers(params: PostAnswerParams): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/replies`,
    method: 'post',
    data: params,
  })
}

// 分页查询回复、回答列表
export function getReply(params: ReplyPageQuery): Promise<ApiResponse<PageDTO<Reply>>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/replies/page`,
    method: 'get',
    params,
  })
}

/**
 * 点赞 / 取消点赞。
 *
 * 一个接口承担两个动作，由 `liked` 区分（后端契约如此，不要拆成本地两套调用）。
 * 返回 void，点赞数由后端异步聚合，页面不要拿本地计数去加一减一。
 */
export function putLiked(params: PutLikedParams): Promise<ApiResponse<null>> {
  return request({
    url: `${REMARK_API_PREFIX}/v2/likes`,
    method: 'post',
    data: params,
  })
}

/**
 * 批量查询"当前用户已点赞的 bizId"（`GET /remark/v2/likes/list?bizIds=1,2,3`）。
 *
 * 为什么必须有这个接口：`NoteVO` 里**没有** `liked` 字段（笔记的点赞状态由 tj-remark 持有），
 * 页面要渲染"是否已点赞"只能问这里；一次问一批，避免每张卡片发一次请求。
 *
 * `bizIds` 用逗号拼接：Spring 的 `@RequestParam List<Long>` 支持逗号分隔，
 * 而 axios 默认数组序列化成 `bizIds[]=1`，参数名对不上。
 */
export function getLikedIds(bizIds: Id[]): Promise<ApiResponse<Id[]>> {
  return request({
    url: `${REMARK_API_PREFIX}/v2/likes/list`,
    method: 'get',
    params: { bizIds: bizIds.join(',') },
  })
}
