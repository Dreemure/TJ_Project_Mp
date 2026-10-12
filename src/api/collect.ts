import type { ApiResponse, Id, PageDTO } from './types'
/**
 * 收藏相关接口。
 *
 * 为什么收藏放在 `@/api/collect.ts` 而**不是**新加一个 `COLLECT_API_PREFIX`：
 *   后端收藏与点赞同属 `tj-remark` 服务（`CollectRecordController` / `LikedRecordController`），
 *   网关只有一条 `/remark/**` 路由。加一个 `/collect` 前缀会直接 404，
 *   所以这里复用 `REMARK_API_PREFIX`。
 *
 * 为什么"收藏"和"取消收藏"是同一个 POST：
 *   后端契约用请求体里的 `collected` 布尔值区分（与点赞的 `liked` 完全对称），
 *   前端同一个按钮点两次即可，不需要自己维护 POST/DELETE 两条路径。
 *   后端 `CollectFormDTO#bizType` 允许为空，为空时按 `COURSE` 归一化 —— 这里显式传，避免歧义。
 *
 * 身份一律由网关透传的 token 决定，三个接口都不接收 userId。
 */
import request from '@/utils/request'
import { REMARK_API_PREFIX } from './prefix'

// ============================================================
//  类型
// ============================================================

/** 收藏的业务类型；目前只有课程，其余类型后端按字符串透传 */
export const COLLECT_BIZ_TYPE = {
  /** 课程（`collect_record.biz_type` 的默认值） */
  COURSE: 'COURSE',
} as const

export type CollectBizType = (typeof COLLECT_BIZ_TYPE)[keyof typeof COLLECT_BIZ_TYPE]

/** 收藏 / 取消收藏请求体，对应后端 `CollectFormDTO` */
export interface CollectFormDTO {
  /** 收藏的业务 id：`bizType=COURSE` 时是课程 id */
  bizId: Id
  /** 业务类型，如 `COURSE` */
  bizType: CollectBizType
  /** true 收藏；false 取消收藏 */
  collected: boolean
}

/**
 * 我的收藏列表项，对应后端 `CollectVO`。
 *
 * `title` / `coverUrl` 是后端跨服务（tj-course）现查补上的，
 * **查不到时字段会缺失**（不是空串）：fastjson2 默认不输出 null 字段。
 * 页面要按"可能没有标题/封面"渲染兜底，而不是假定一定有值。
 */
export interface CollectVO {
  /** 收藏记录 id（不是课程 id；课程 id 是 `bizId`） */
  id: Id
  bizId: Id
  bizType: string
  /** 标题：`bizType=COURSE` 时是课程名称，跨服务取不到时缺失 */
  title?: string
  /** 封面 url，跨服务取不到时缺失 */
  coverUrl?: string
  /** 收藏时间 */
  createTime: string
}

/** 我的收藏分页查询参数（后端 `CollectPageQuery` 继承 `PageQuery`） */
export interface CollectPageQuery {
  pageNo?: number
  pageSize?: number
  /** 为空时后端按 `COURSE` 处理 */
  bizType?: CollectBizType
}

// ============================================================
//  接口
// ============================================================

/**
 * 收藏或取消收藏（`POST /remark/v2/collects`）。
 *
 * 后端返回 `void`，`data` 为 null；调用方只需要在成功后刷新本地状态。
 */
export function collectOrCancel(data: CollectFormDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${REMARK_API_PREFIX}/v2/collects`,
    method: 'post',
    data,
  })
}

/**
 * 批量查询"当前用户已收藏的 bizId"（`GET /remark/v2/collects/list?bizIds=1,2,3`）。
 *
 * 为什么一次问一批：列表页每张卡片都发一次请求会打爆网关。
 * 后端返回的是 `Set<Long>`，JSON 里就是 id 数组（雪花号是字符串、小 id 是数字）；
 * 调用方判断回显请用 `sameId` 或把两边都 `String(...)`，不要用 `includes` 直接比。
 *
 * `bizIds` 用逗号拼接成单个 query 值：Spring 的 `@RequestParam List<Long>` 支持逗号分隔，
 * 而 axios 默认的数组序列化是 `bizIds[]=1&bizIds[]=2`，参数名对不上。
 */
export function getCollectedIds(bizIds: Id[]): Promise<ApiResponse<Id[]>> {
  return request({
    url: `${REMARK_API_PREFIX}/v2/collects/list`,
    method: 'get',
    params: { bizIds: bizIds.join(',') },
  })
}

/**
 * 分页查询我的收藏（`GET /remark/v2/collects/page`）。
 *
 * 参数名必须是 `pageNo` / `pageSize`（后端 `PageQuery`），写 `page` 后端会忽略。
 */
export function getCollectPage(params: CollectPageQuery): Promise<ApiResponse<PageDTO<CollectVO>>> {
  return request({
    url: `${REMARK_API_PREFIX}/v2/collects/page`,
    method: 'get',
    params,
  })
}
