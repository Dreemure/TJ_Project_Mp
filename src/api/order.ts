/**
 * 订单接口（小程序端）—— 已接小程序自己的后端（Elysia）。
 *
 * <p>这一层只做两件事：把课程 id 列表交给后端下单、把订单形状告诉页面。
 * 之所以要有它，是因为**支付流程的第一步是下单**：
 * `POST /api/pay/prepay` 要的是**业务订单号**（`tj_trade.order.id`），
 * 不是课程 id。之前详情页拿课程 id 当订单号去申请支付（占位做法），
 * 真实环境下会得到一个"订单不存在"的错误 —— 链路要通，这一步绕不过去。
 */

import { post } from '@/utils/request'
import { ORDER_API_PREFIX } from './prefix'

/** 订单状态（与后端 `ORDER_STATUS`、Java 侧 `tj_trade.order.status` 同一套语义） */
export const ORDER_STATUS = {
  /** 待支付 */
  PENDING_PAY: 1,
  /** 已支付 */
  PAID: 2,
  /** 已关闭 */
  CLOSED: 3,
  /** 已完成 */
  FINISHED: 4,
  /** 已报名（免费课下单即开通） */
  ENROLLED: 5,
  /** 已申请退款 */
  REFUNDING: 6,
} as const

/** 订单明细（对应后端 `OrderDetailView`） */
export interface OrderDetailItem {
  id: string
  courseId: string
  /** 课程名 */
  name: string
  coverUrl: string
  /** 单价，单位**分 */
  price: number
  priceText: string
  realPayAmount: number
  /** 课程有效期（月）；null 表示永久 */
  validDuration: number | null
  courseExpireTime: string | null
  status: number
}

/** 订单（对应后端 `OrderView`） */
export interface OrderView {
  id: string
  status: number
  /** 状态文案（后端给，避免各端各写一套状态映射） */
  message: string
  totalAmount: number
  realAmount: number
  discountAmount: number
  totalAmountText: string
  realAmountText: string
  payChannel: string
  payOrderNo: string | null
  createTime: string | null
  payTime: string | null
  closeTime: string | null
  finishTime: string | null
  details: OrderDetailItem[]
}

/** 下单结果：订单本体 + 是否还需要支付 */
export interface CreateOrderResult extends OrderView {
  /**
   * ⚠️ `false` 表示**总金额为 0（免费课），订单已直接开通**，前端应**跳过支付面板**。
   * 不看这个标志就进支付流程的话，用户会看到一个"应付 0 元"的支付面板并失败 ——
   * 微信明确要求 `total_fee > 0`。
   */
  needPay: boolean
}

/**
 * 创建订单。
 * 接口：`POST /api/order/create` 🔒
 *
 * <h3>为什么不传金额</h3>
 * 后端**不接受前端传的金额**，价格一律以数据库为准。
 * 这是防"改价格"攻击的唯一正确做法：只要前端能影响金额，这个洞就必然存在。
 * 所以入参只有课程 id。
 *
 * <h3>可能的业务错误（都要给用户看得懂的提示）</h3>
 * <ul>
 *   <li>**409** 已拥有该课程（`msg` 里带课程名）→ 引导去"我的课程"；</li>
 *   <li>**404** 课程不存在或已下架；</li>
 *   <li>**400** 课程数量越界（1~20 门）。</li>
 * </ul>
 */
export function createOrder(courseIds: string[]): Promise<CreateOrderResult> {
  return post<CreateOrderResult>(`${ORDER_API_PREFIX}/create`, { courseIds })
}
