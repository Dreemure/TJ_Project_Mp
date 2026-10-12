/**
 * 网关路由前缀常量。
 *
 * 为什么每个域名单独一个常量、而不是在调用处写字符串字面量：
 *   这些前缀必须与后端 `tj-gateway` 的 `docker/nacos/gateway-service.yaml` 逐条一致
 *   （`Path=/<前缀>/**` + `StripPrefix=1`，前缀在转发前被剥掉，子服务只看到 `/v2/...`）。
 *   集中在一处，改路由时只需要动这个文件，也不会出现 `/learning` 写成 `/learn` 这种静默 404。
 *
 * 注意：**收藏不加新前缀**，它和点赞同属 tj-remark，复用 `REMARK_API_PREFIX`；
 * 消息通知属于 tj-message（网关路由 id=message），所以新增 `MESSAGE_API_PREFIX`。
 */
export const SEARCH_API_PREFIX = '/search'
export const COURSE_API_PREFIX = '/course'
export const LEARNING_API_PREFIX = '/learning'
export const MEDIA_API_PREFIX = '/media'
export const PROMOTION_API_PREFIX = '/promotion'
export const EXAM_API_PREFIX = '/exam'
export const TRADE_API_PREFIX = '/trade'
export const USER_API_PREFIX = '/user'
export const AUTH_API_PREFIX = '/auth'
export const REMARK_API_PREFIX = '/remark'
/** 消息通知 / 私信（tj-message，收件箱 `/message/v2/inboxes`） */
export const MESSAGE_API_PREFIX = '/message'
