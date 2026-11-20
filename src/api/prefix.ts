/**
 * 小程序后端（`TJ_Project_Mp_Api`，Elysia）的路由前缀。
 *
 * <h3>⚠️ 这里**不再**与门户 `TJ_Project_Protal/src/api/prefix.ts` 一致了（有意的）</h3>
 * 原来这些前缀抄的是 Java 网关的路由表（`/auth`、`/course`…，网关 `StripPrefix=1`），
 * 目的是"两端调同一个接口时路径不会手抄错"。**这个前提已经变了**：
 * 小程序的公开入口是 BFF，统一使用 `/api/**`，并按业务分组
 * （`/api/profile`、`/api/order`）；BFF 再把这些路径映射到 Java 的 `/user`、`/trade`。
 *
 * 所以本文件现在是**小程序后端路由表的镜像**，它和门户那份**故意不同**：
 * 为了"看起来一致"去抄 Java 前缀，结果只会是 404。两边的差异清单见
 * `TJ_Project_Mp_Api/docs/diff-vs-java.md` 的 2.1 节。
 *
 * <h3>为什么保留 `API_PREFIX` 这个中间量</h3>
 * 后端所有业务路由都在 `/api` 下，写成一个常量后"改前缀"只有一处；
 * 各分组常量拼出来是 `/api/course` 这种完整值，页面/接口文件直接拿去用，
 * 不会出现"某个文件忘了带 /api"这种只错一条的写法。
 */

/** 后端统一前缀（Elysia 侧所有业务路由都挂在它下面） */
export const API_PREFIX = '/api'

/** 认证：登录（wx/phone）、当前账号、登出、能力自检 */
export const AUTH_API_PREFIX = `${API_PREFIX}/auth`

/**
 * 个人资料。
 *
 * <p>⚠️ 对应 Java 侧的 `/user/**`，名字不一样是**故意的**：后端按"这个接口是干什么的"
 * 分组（资料就是资料），而不是按"哪张表/哪个微服务"。语义上还多一层差异 ——
 * `PUT /api/profile` 写的是小程序自己的 `tj_user.mp_account`，
 * **不会**改 Java 侧的 `tj_user.user_detail`。
 */
export const PROFILE_API_PREFIX = `${API_PREFIX}/profile`

/** 课程：列表、详情、目录、分类、推荐位 */
export const COURSE_API_PREFIX = `${API_PREFIX}/course`

/** 搜索：关键词检索、热门搜索词（与课程分开，因为搜索的入参契约不同：key 必填） */
export const SEARCH_API_PREFIX = `${API_PREFIX}/search`

/** 学习：我的课程、学习进度上报 */
export const LEARNING_API_PREFIX = `${API_PREFIX}/learning`

/** 订单（对应 Java 侧的 `/trade/**`） */
export const ORDER_API_PREFIX = `${API_PREFIX}/order`

export const CART_API_PREFIX = `${API_PREFIX}/cart`

/** 支付：预下单、支付状态、能力自检、微信回调 */
export const PAY_API_PREFIX = `${API_PREFIX}/pay`

/*
 * 这里**删掉了** `REMARK_API_PREFIX`（互动服务：问答、笔记）。
 * 原因是后端根本没有 `/api/remark/**` —— 它属于"照着 Java 侧抄下来、但在这边不存在"
 * 的声明。留着它的唯一后果是将来有人照着它写请求，然后拿到 404 却以为是环境问题。
 * 真要做笔记/问答时再加，那时它对应的后端路由一定已经存在了。
 */
