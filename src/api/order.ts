import type { ApiResponse, Id, PageDTO, PageQuery } from './types'
/**
 * 订单 / 购物车 / 支付 / 退款接口（网关前缀 `/trade` → trade-service）。
 *
 * 为什么整份重写：老前端的字段很多是照老项目页面猜的（`orderNo` / `amount` / `payAmount` /
 * `createdAt` / `courses[]`），而后端 `OrderPageVO` / `OrderVO` 真实字段是
 * `realAmount` / `totalAmount` / `createTime` / `details[]`。字段名不一致时页面会静默显示空白，
 * 比报错更难查，所以这里按后端 VO 逐个对齐。
 *
 * 三个容易踩的点：
 *   1. 金额单位统一是**分**（`Integer`），字段名是 `realAmount`（实付）/ `totalAmount`（明细合计）；
 *   2. 下单接口需要**预下单生成的 orderId**（`PlaceOrderDTO.orderId` 是必填），不是只传 courseIds；
 *   3. 支付申请返回的是**一个字符串**（支付二维码内容 / 跳转 url），不是对象。
 */
import request from '@/utils/request'
import { TRADE_API_PREFIX } from './prefix'

// ============================================================
//  订单
// ============================================================

/**
 * 订单状态。
 *
 * 取值以后端 `OrderPageVO#status` 的注释为准：
 * 1 待支付、2 已支付、3 已关闭、4 已完成、5 已报名、6 已申请退款。
 * 注意这与"老项目页面注释"不一致（老页面写 0/1/2/3/4），以后端为准。
 */
export type OrderStatus = 1 | 2 | 3 | 4 | 5 | 6

/**
 * 订单明细中的课程，对应后端 `OrderDetailVO`。
 *
 * 注意：`id` 是**订单条目 id**（退款时要用它，叫 `orderDetailId`），课程 id 是 `courseId`；
 * 课程名是 `name`（不是 `courseName`），封面是 `coverUrl`。
 */
export interface OrderDetailVO {
  /** 订单条目 id（退款申请传这个） */
  id: Id
  /** 所属订单 id */
  orderId?: Id
  courseId: Id
  /** 课程名称 */
  name: string
  coverUrl?: string
  /** 课程价格，单位分 */
  price?: number
  /** 实付金额，单位分 */
  realPayAmount?: number
  /** 退款状态 */
  refundStatus?: number
  /** 优惠券规则文案 */
  couponDesc?: string
  /** 是否可以退款 */
  canRefund?: boolean
}

/**
 * 订单列表项，对应后端 `OrderPageVO`。
 *
 * 列表页所需的一切都在这里（含 `details`），不需要再逐单查详情。
 */
export interface OrderPageVO {
  id: Id
  /** 订单创建时间 */
  createTime?: string
  /** 实付金额，单位分 */
  realAmount?: number
  /** 订单明细金额，单位分 */
  totalAmount?: number
  status: OrderStatus
  /** 后端拼好的状态文案，页面直接用，不要自己 switch */
  statusDesc?: string
  details?: OrderDetailVO[]
}

/** 订单进度节点，对应后端 `OrderProgressNodeVO` */
export interface OrderProgressNodeVO {
  name: string
  time?: string
}

/**
 * 订单详情，对应后端 `OrderVO`。
 *
 * 比列表项多了 `progressNodes`（进度时间线）、`discountAmount`（优惠总额）
 * 与 `message`（状态备注）。`discountAmount` 后端是 `Double`，其余金额是 `Integer`。
 */
export interface OrderVO {
  id: Id
  createTime?: string
  realAmount?: number
  totalAmount?: number
  /** 优惠券规则文案（可能有多个） */
  couponDesc?: string
  /** 优惠总金额 */
  discountAmount?: number
  status: OrderStatus
  statusDesc?: string
  /** 状态备注 */
  message?: string
  /** 订单进度时间线 */
  progressNodes?: OrderProgressNodeVO[]
  details?: OrderDetailVO[]
}

/** 订单列表查询参数，对应后端 `OrderPageQuery`（只有 status 一个业务字段） */
export interface OrderPageQuery extends PageQuery {
  status?: OrderStatus
}

/** 兼容旧名：页面仍在 import `OrderListParams`，形状与 `OrderPageQuery` 一致 */
export type OrderListParams = OrderPageQuery

/** 结算页里的课程，对应后端 `OrderCourseVO` */
export interface OrderCourseVO {
  id: Id
  name: string
  coverUrl?: string
  /** 价格，单位分 */
  price?: number
}

/**
 * 优惠方案，对应后端 `CouponDiscountDTO`。
 *
 * `discountDetail` 是 `Map<Long, Integer>`：JSON 对象的 key 一定是字符串，
 * 所以 TS 里是 `Record<string, number>`（key = 课程 id 的字符串形式，value = 该课优惠金额）。
 */
export interface CouponDiscountDTO {
  /** 本方案用到的用户优惠券 id 集合 */
  ids?: Id[]
  /** 优惠券规则文案 */
  rules?: string[]
  /** 本订单最大优惠金额，单位分 */
  discountAmount?: number
  /** 优惠明细：key 是课程 id（字符串），value 是该课优惠金额 */
  discountDetail?: Record<string, number>
}

/**
 * 预下单返回（结算页），对应后端 `OrderConfirmVO`。
 *
 * 注意没有 `amount` / `coupons` 字段：金额是 `totalAmount`，
 * 可选优惠方案在 `discounts`，订单里的课程在 `courses`。
 */
export interface OrderConfirmVO {
  /** 预下单生成的订单 id，下单时必须回传 */
  orderId: Id
  /** 订单总金额，单位分 */
  totalAmount?: number
  /** 可用优惠方案 */
  discounts?: CouponDiscountDTO[]
  /** 订单中的课程 */
  courses?: OrderCourseVO[]
}

/**
 * 下单入参，对应后端 `PlaceOrderDTO`。
 *
 * 三个字段在后端都有校验：`courseIds` 1-10 门、`orderId` 必填（必须是预下单拿到的那个）。
 * 优惠券是**数组** `couponIds`（一个订单可能叠加多张券）。
 */
export interface PlaceOrderDTO {
  /** 要购买的课程 id 列表（1-10 门） */
  courseIds: Id[]
  /** 使用的用户优惠券 id 列表，可为空 */
  couponIds?: Id[]
  /** 预下单生成的订单 id */
  orderId: Id
}

/** 下单 / 报名结果，对应后端 `PlaceOrderResultVO` */
export interface PlaceOrderResultVO {
  orderId: Id
  /** 应付金额，单位分 */
  payAmount?: number
  /** 待支付订单超时时间 */
  payOutTime?: string
  /** 订单状态：1 待支付 2 已支付 3 已关闭 4 已完成 5 已报名 6 申请退款 */
  status?: number
}

// 分页查询我的订单
export function getOrderListes(params: OrderPageQuery): Promise<ApiResponse<PageDTO<OrderPageVO>>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/orders/page`,
    method: 'get',
    params,
  })
}

/**
 * 分页查询我的订单（`getOrderListes` 的别名）。
 *
 * 两者指向**同一个后端接口**（`GET /v2/orders/page`），保留旧名只是为了不改动已有 import。
 */
export function getOrderPages(params: OrderPageQuery): Promise<ApiResponse<PageDTO<OrderPageVO>>> {
  return getOrderListes(params)
}

// 根据 id 查询订单详细信息
export function getOrderDetails(id: Id): Promise<ApiResponse<OrderVO>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/orders/${id}`,
    method: 'get',
  })
}

/** 预下单入参：`courseIds` 是列表，走 query 参数 */
export interface ConfirmOrderInfoParams {
  courseIds: Id[]
}

/**
 * 预下单：生成订单 id 并返回可用优惠方案。
 *
 * `courseIds` 后端是 `@RequestParam List<Long>`，这里拼成逗号分隔的单个值：
 * axios 默认会序列化成 `courseIds[]=1`，参数名与后端对不上。
 */
export function confirmOrderInfo(params: ConfirmOrderInfoParams): Promise<ApiResponse<OrderConfirmVO>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/orders/prePlaceOrder`,
    method: 'get',
    params: { courseIds: params.courseIds.join(',') },
  })
}

// 下单
export function setOrder(params: PlaceOrderDTO): Promise<ApiResponse<PlaceOrderResultVO>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/orders/placeOrder`,
    method: 'post',
    data: params,
  })
}

// 免费课立刻报名（返回下单结果，不是 void）
export function enrolledFreeCourse(id: Id): Promise<ApiResponse<PlaceOrderResultVO>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/orders/freeCourse/${id}`,
    method: 'post',
  })
}

// 取消订单
export function cancelOrder(id: Id): Promise<ApiResponse<null>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/orders/${id}/cancel`,
    method: 'put',
  })
}

// 删除订单
export function delOrder(id: Id): Promise<ApiResponse<null>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/orders/${id}`,
    method: 'delete',
  })
}

// ============================================================
//  购物车
// ============================================================

/**
 * 购物车条目，对应后端 `CartVO`。
 *
 * `price` 是"加入购物车时的价格"，`nowPrice` 是当前价格（可能已降价），
 * `expired` 表示课程已过期 —— 页面提示"降价/失效"就用这几个字段。
 */
export interface CartVO {
  /** 购物车条目 id（删除时用它，不是课程 id） */
  id: Id
  courseId: Id
  courseName: string
  coverUrl?: string
  /** 加入购物车时的价格，单位分 */
  price?: number
  /** 当前价格，单位分 */
  nowPrice?: number
  /** 课程是否已过期 */
  expired?: boolean
}

/** 兼容旧名：页面仍在 import `CartItem`，形状与 `CartVO` 一致 */
export type CartItem = CartVO

/** 加入购物车入参，对应后端 `CartsAddDTO` */
export interface CartsAddDTO {
  courseId: Id
}

// 将课程加入购物车
export function putCarts(data: CartsAddDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/carts`,
    method: 'post',
    data,
  })
}

// 获取购物车中的课程
export function getCarts(): Promise<ApiResponse<CartVO[]>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/carts`,
    method: 'get',
  })
}

// 批量将课程从购物车中删除（后端按购物车条目 id 删除）
export function delCarts(ids: Id[]): Promise<ApiResponse<null>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/carts`,
    method: 'delete',
    params: { ids: ids.join(',') },
  })
}

// ============================================================
//  支付
// ============================================================

/** 支付渠道，对应后端 `PayChannelVO` */
export interface PayChannelVO {
  id: Id
  name: string
  /** 渠道编码（唯一标识），如 wxPay / aliPay —— 支付申请时要回传它，不是 id */
  channelCode: string
  /** 优先级，数字越小越靠前 */
  channelPriority?: number
  /** 渠道图标 */
  channelIcon?: string
}

/** 兼容旧名：页面仍在 import `PayChannel`，形状与 `PayChannelVO` 一致 */
export type PayChannel = PayChannelVO

/** 支付申请入参，对应后端 `PayApplyFormDTO` */
export interface PayApplyFormDTO {
  orderId: Id
  /** 支付渠道**编码**（`PayChannelVO.channelCode`），不是渠道 id */
  payChannelCode: string
}

// 支付渠道列表（后端不接受参数）
export function getPayMethod(): Promise<ApiResponse<PayChannelVO[]>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/pay/channels`,
    method: 'get',
  })
}

/**
 * 支付申请。
 *
 * **返回值是一个字符串**（后端 `String applyPayOrder(...)`）：内容是支付二维码 url /
 * 收款码字符串，页面直接用它渲染二维码，不要再找 `qrCodeUrl` 字段。
 */
export function getPayUrl(data: PayApplyFormDTO): Promise<ApiResponse<string>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/pay/order`,
    method: 'post',
    data,
  })
}

/** 查询支付状态入参 */
export interface QueryPayStateParams {
  orderId: Id
}

/**
 * 查询订单支付状态。
 *
 * 返回的是 `PlaceOrderResultVO`（`orderId` / `payAmount` / `payOutTime` / `status`），
 * 不是老前端声明的 `{status, expireTime}`；轮询到 status=2/5 即支付完成。
 */
export function getPayState(params: QueryPayStateParams): Promise<ApiResponse<PlaceOrderResultVO>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/orders/${params.orderId}/status`,
    method: 'get',
  })
}

// ============================================================
//  退款
// ============================================================

/**
 * 退款申请入参，对应后端 `RefundFormDTO`。
 *
 * 三个字段都必填，而且**按订单条目（orderDetailId）退款**，不是按订单 id ——
 * 一个订单里可能只想退其中一门课。老前端的 `{orderId, reason}` 后端不接收。
 */
export interface RefundFormDTO {
  /** 订单条目 id（`OrderDetailVO.id`） */
  orderDetailId: Id
  /** 退款原因（选项文案） */
  refundReason: string
  /** 问题说明 */
  questionDesc: string
}

/** 兼容旧名：页面仍在 import `RefundApplyParams`，形状与 `RefundFormDTO` 一致 */
export type RefundApplyParams = RefundFormDTO

/**
 * 退款详情，对应后端 `RefundApplyVO`（`tj-trade` → `Model/Vo/RefundApplyVO.java`，字段逐个核对过）。
 *
 * 注意没有 `amount` / `reason` 字段：金额是 `realPayAmount`，原因是 `refundReason`，
 * 状态 `status` 的取值是 1 待审批 / 2 取消退款 / 3 同意退款 / 4 拒绝退款 / 5 退款成功 / 6 退款失败。
 *
 * 两个流水号 `payOrderNo` / `refundOrderNo` 在后端是 `Long`，与其它 id 一样受
 * `BrowserCompatible` 影响（雪花号下发成字符串、小数字是 JSON 数字），所以按 `Id` 声明、
 * 页面直接原样展示，不要 `Number()`。
 */
export interface RefundApplyVO {
  id: Id
  orderDetailId?: Id
  orderId?: Id
  /** 支付流水单号（后端 `Long`） */
  payOrderNo?: Id
  /** 退款状态：1 待审批 2 取消退款 3 同意退款 4 拒绝退款 5 退款成功 6 退款失败 */
  status?: number
  /** 申请退款原因 */
  refundReason?: string
  /** 申请退款说明 */
  questionDesc?: string
  /** 状态描述文案 */
  message?: string
  /** 退款金额（实付金额），单位分 */
  realPayAmount?: number
  /** 优惠总金额，单位分 */
  discountAmount?: number
  /** 课程名称 */
  name?: string
  /** 课程价格，单位分 */
  price?: number
  couponDesc?: string
  /** 支付方式 */
  payChannel?: string
  /** 退款方式 */
  refundChannel?: string
  /** 退款流水单号（后端 `Long`） */
  refundOrderNo?: Id
  /** 订单时间 */
  orderTime?: string
  /** 支付时间 */
  paySuccessTime?: string
  /** 退款申请时间 */
  createTime?: string
  /** 审批时间 */
  approveTime?: string
  /** 审批意见 */
  approveOpinion?: string
  /** 审批备注 */
  remark?: string
  /** 学员昵称 */
  studentName?: string
  /** 学员手机号 */
  mobile?: string
  /** 退款申请人，格式：角色-名字 */
  refundProposerName?: string
  /** 退款失败原因 */
  failedReason?: string
}

/** 兼容旧名：页面仍在 import `RefundDetail`，形状与 `RefundApplyVO` 一致 */
export type RefundDetail = RefundApplyVO

// 退款申请（后端返回 void）
export function refundsApply(data: RefundFormDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/refund-apply`,
    method: 'post',
    data,
  })
}

// 退款详情（按"订单条目 id"查询）
export function refundsDetails(id: Id): Promise<ApiResponse<RefundApplyVO>> {
  return request({
    url: `${TRADE_API_PREFIX}/v2/refund-apply/detail/${id}`,
    method: 'get',
  })
}
