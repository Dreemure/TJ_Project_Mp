/**
 * 接口层的公共类型与纯函数。
 *
 * 为什么单独放一个文件（而不是继续写在 `@/utils/request`）：
 *   `utils/request.ts` 会创建 axios 实例，并 import `@/router`（用于登录失效跳转），
 *   而 `@/router` 又依赖 `virtual:generated-layouts` 这类虚拟模块。
 *   结果就是：**任何只想引用一下 `ApiResponse` 类型的地方，都会被拖着拉进整个 axios + 路由**，
 *   在单元测试里直接报错（虚拟模块无法解析）。
 *
 *   把「响应结构 + 解包函数」这类纯声明挪到这里后：
 *     - `@/api/*.ts` 与页面可以只依赖契约，不依赖运行时实例；
 *     - 单元测试可以直接 import，不再被虚拟模块绊住。
 *
 * `@/utils/request` 仍然 re-export 这两个成员，老的 import 路径不受影响。
 */

/** 后端统一返回结构 */
export interface ApiResponse<T = unknown> {
  code: number
  msg?: string
  data: T
}

/**
 * 把统一响应体解包成业务数据，专供 `useRequest` 的 `formatResult` 使用。
 *
 * 响应拦截器返回的是**整个** `{ code, msg, data }`，所以服务函数拿到的是
 * `ApiResponse<T>`；页面用 `useRequest` 时统一传这个函数即可拿到 `T`：
 *
 * ```ts
 * import { useRequest } from 'vue-hooks-plus'
 * import { unwrapData } from '@/api/types'
 *
 * const { data, loading, run } = useRequest(() => getClassList(id), {
 *   formatResult: unwrapData,
 * })
 * ```
 *
 * 后端异常 / 未返回 data 时返回 `undefined`，页面用 `?? []` 之类的兜底即可，
 * 不会因为 `data` 为 undefined 而崩。
 */
export function unwrapData<T>(res: ApiResponse<T> | undefined | null): T | undefined {
  return res?.data
}

/**
 * 课程分类节点。
 *
 * 后端返回的是三级分类**树**（`getClassCategorys`），所以这里带 `children`。
 * 放在 api 层是因为它描述的是接口返回的数据形状；
 * `@/components/types` 会 re-export 给组件用。
 *
 * 字段对齐后端 `tj-course` 的 `SimpleCategoryVO`：除 id/name/children 外还有
 * `level`（层级）与 `parentId`（父分类），一并声明出来，页面按需取用。
 */
export interface CategoryNode {
  id: Id
  name: string
  /** 子分类；叶子节点没有该字段（后端 fastjson2 默认不输出 null 字段） */
  children?: CategoryNode[]
  /** 层级：1 / 2 / 3 */
  level?: number
  /** 父分类 id；顶级分类为 0 或缺失 */
  parentId?: Id
}

/**
 * 后端分页**返回**结构，对应 `tj-common` 的 `PageDTO<T>`。
 *
 * 为什么不用数组 + 自定义 `{list, total}`：后端所有分页接口（笔记、问答、回答、
 * 课程搜索、订单、我的优惠券、考试记录、收藏、消息）返回的都是同一个 `PageDTO`，
 * 统一声明一次，各 api 文件直接 `PageDTO<XxxVO>` 引用即可。
 *
 * 注意 `total` / `pages` 是 Java `Long`：后端**已移除** `WriteLongAsString`、只保留
 * `BrowserCompatible`，而 fastjson2 的 `FieldWriterInt64` 判据是
 * `writeAsString = browserCompatible && !TypeUtils.isJavaScriptSupport(value)`
 * —— 只有雪花号（≈1.9e18，超出 JS 安全整数范围）会被写成字符串，
 * `total` / `pages` 这种小数字仍然是 JSON 数字（实测：total=123 输出 `123`）。
 * 所以这两个字段按 `number` 声明，不要去 `Number(...)` 或者当字符串比较。
 */
export interface PageDTO<T> {
  /** 总条数 */
  total: number
  /** 总页码数 */
  pages: number
  /** 当前页数据 */
  list: T[]
}

/**
 * 后端分页**请求**参数，对应 `tj-common` 的 `PageQuery`。
 *
 * 字段名必须是 `pageNo` / `pageSize`：后端 `PageQuery` 就这两个属性，
 * 老前端写的 `page` 会直接被 Spring 忽略 → 分页永远停在第 1 页 20 条。
 */
export interface PageQuery {
  /** 页码，从 1 开始（后端默认 1） */
  pageNo?: number
  /** 每页大小（后端默认 20） */
  pageSize?: number
  /** 是否升序（仅部分接口生效） */
  isAsc?: boolean
  /** 排序字段（仅部分接口生效） */
  sortBy?: string
}

/**
 * 业务 id（Java `Long`）。
 *
 * 为什么是 `number | string` 而不是单纯的 `number`：
 *   后端 `tj-common` 的 `Fastjson2Config` 移除了 `WriteLongAsString`，但**保留** `BrowserCompatible`，
 *   而 fastjson2 的 `FieldWriterInt64` 是按
 *   `writeAsString = browserCompatible && !TypeUtils.isJavaScriptSupport(value)` 决定的：
 *     - 雪花 id（如 `1587999779978223618`，≈1.9e18 > 2^53-1）**仍然是字符串**；
 *     - 小 id（如 `42`）是 JSON 数字。
 *   所以「id」在前端既可能是 string 也可能是 number，一律**当字符串用、不要数值化**：
 *   `Number('1587999779978223618')` 会变成 `1587999779978223600`，直接换了一门课。
 *
 * 用法约定：
 *   - 传参 / 拼路径时原样透传（要拼字符串用 `String(id)`，幂等安全）；
 *   - 比较两个 id 用 `sameId`，不要写 `===`。
 */
export type Id = number | string

/**
 * 比较两个业务 id 是否相同。id 可能是 string（雪花号）也可能是 number（小 id），直接 === 会误判。
 */
export function sameId(a: Id | null | undefined, b: Id | null | undefined): boolean {
  return a != null && b != null && String(a) === String(b)
}
