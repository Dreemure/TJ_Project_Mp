/**
 * 网关路由前缀。
 *
 * <p>与门户 `TJ_Project_Protal/src/api/prefix.ts` 的定义**逐字一致** ——
 * 这些前缀来自网关路由表（`StripPrefix=1`），是跨端共用的约定，
 * 两端不一致会导致"门户能调通、小程序 404"。
 *
 * <p>只声明小程序实际用到的服务，不照搬全部：多声明一个就多一处将来会忘记删的死代码。
 */

/** 认证服务：登录、登出、刷新 token、公钥 */
export const AUTH_API_PREFIX = '/auth'

/** 用户服务：账号资料、注册 */
export const USER_API_PREFIX = '/user'

/** 课程服务：分类、课程详情 */
export const COURSE_API_PREFIX = '/course'

/** 搜索服务：课程检索、推荐、热门词 */
export const SEARCH_API_PREFIX = '/search'

/** 学习服务：我的课程、学习记录 */
export const LEARNING_API_PREFIX = '/learning'

/** 交易服务：订单 */
export const TRADE_API_PREFIX = '/trade'

/** 支付服务：支付单、退款 */
export const PAY_API_PREFIX = '/pay'

/** 互动服务：问答、笔记 */
export const REMARK_API_PREFIX = '/remark'
