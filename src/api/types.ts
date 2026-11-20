/**
 * 跨接口共用的响应类型（后端契约的**类型镜像**，不含任何请求逻辑）。
 *
 * <p>存在的理由：`PageResult` 被课程列表、搜索、我的课程三处共用。
 * 定义在某个具体接口文件里再让别人 import，会形成"课程文件是学习模块的依赖"
 * 这种说不通的依赖方向；而复制三份则会在后端调整分页契约时只改到一处。
 */

/**
 * BFF 的分页响应。课程列表和我的课程可能省略 `pages`，
 * 调用方通过 `pageNo * pageSize < total` 判断是否还有下一页。
 */
export interface PageResult<T> {
  total: number
  pageNo: number
  pageSize: number
  list: T[]
  /** 部分接口附带的总页数。 */
  pages?: number
}
