/**
 * 跨接口共用的响应类型（后端契约的**类型镜像**，不含任何请求逻辑）。
 *
 * <p>存在的理由：`PageResult` 被课程列表、搜索、我的课程三处共用。
 * 定义在某个具体接口文件里再让别人 import，会形成"课程文件是学习模块的依赖"
 * 这种说不通的依赖方向；而复制三份则会在后端调整分页契约时只改到一处。
 */

/**
 * 分页结果 —— 与后端 `src/utils/response.ts` 的 `PageResult<T>` 对应。
 *
 * <h3>⚠️ `pages` 字段是"文档里有、实际不一定有"的</h3>
 * `response.page()` 助手会拼上 `pages`，但**不是所有列表接口都走它**：
 * `/api/course/list` 与 `/api/learning/my-courses` 直接把 service 的返回
 * `{ total, pageNo, pageSize, list }` 透传出去，**没有 `pages`**
 * （见 `docs/api.md` §1.1 与 `course.service.listCourses` 的返回类型，两者不一致）。
 *
 * 这个差异**不会报错**，只会让"靠 `pages` 判断还有没有下一页"的逻辑
 * 永远拿到 `undefined` → `hasMore` 恒为 false → 上拉加载静默失效。
 * 所以这里把它声明为可选，并要求调用方用 `pageNo * pageSize < total` 自己算。
 */
export interface PageResult<T> {
  total: number
  pageNo: number
  pageSize: number
  list: T[]
  /** ⚠️ 可能不存在，不要依赖它判断还有没有下一页 */
  pages?: number
}
