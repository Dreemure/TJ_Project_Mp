import type { CourseCard } from './course'
import type { OrderStatus } from './order-status'
import type { PageResult } from './types'
import { isLocalH5Preview } from '@/preview/mode'
import { createPreviewOrder, getPreviewOrder, listPreviewOrders, setPreviewOrderStatus } from '@/preview/orders'
import { get, post } from '@/utils/request'
import { ORDER_STATUS } from './order-status'
import { ORDER_API_PREFIX } from './prefix'

export type { OrderStatus } from './order-status'
export { ORDER_STATUS } from './order-status'

const STATUS_LABELS: Record<OrderStatus, string> = {
  [ORDER_STATUS.PENDING_PAY]: '待支付',
  [ORDER_STATUS.PAID]: '已支付',
  [ORDER_STATUS.CLOSED]: '已关闭',
  [ORDER_STATUS.FINISHED]: '已完成',
  [ORDER_STATUS.ENROLLED]: '已报名',
  [ORDER_STATUS.REFUNDING]: '退款处理中',
}

export const MAX_ORDER_COURSES = 20

export interface OrderDetailItem {
  id: string
  courseId: string
  name: string
  coverUrl: string
  price: number
  priceText: string
  realPayAmount: number
  validDuration: number | null
  courseExpireTime: string | null
  status: number
}

export interface OrderView {
  id: string
  status: number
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

export interface CreateOrderResult extends OrderView {
  needPay: boolean
}

export function formatOrderAmount(amount: number): string {
  return `¥${(amount / 100).toFixed(2)}`
}

export function orderStatusLabel(order: Pick<OrderView, 'status' | 'message'>): string {
  return STATUS_LABELS[order.status as OrderStatus] || order.message || '查看订单'
}

export function isCompletedOrder(status: number): boolean {
  return status === ORDER_STATUS.PAID
    || status === ORDER_STATUS.ENROLLED
    || status === ORDER_STATUS.FINISHED
}

export function parseOrderStatus(value?: string): OrderStatus | undefined {
  return Object.values(ORDER_STATUS).find(status => String(status) === value)
}

/** 下单接口只接收课程 ID，金额由服务端计算。 */
export function createOrder(courseIds: string[]): Promise<CreateOrderResult> {
  return post<CreateOrderResult>(`${ORDER_API_PREFIX}/create`, { courseIds }, { toast: false })
}

export async function submitCourseOrder(courses: CourseCard[]): Promise<CreateOrderResult> {
  if (isLocalH5Preview)
    return createPreviewOrder(courses)
  return createOrder(courses.map(course => course.id))
}

export async function fetchOrders(status?: OrderStatus, pageNo = 1): Promise<PageResult<OrderView>> {
  const pageSize = 10
  if (isLocalH5Preview)
    return listPreviewOrders(status, pageNo, pageSize)

  const params = status === undefined ? { pageNo, pageSize } : { status, pageNo, pageSize }
  return get<PageResult<OrderView>>(`${ORDER_API_PREFIX}/list`, params, { toast: false })
}

export async function fetchOrder(id: string): Promise<OrderView> {
  if (isLocalH5Preview)
    return getPreviewOrder(id)
  return get<OrderView>(`${ORDER_API_PREFIX}/detail/${encodeURIComponent(id)}`, undefined, { toast: false })
}

export async function cancelOrder(id: string): Promise<void> {
  if (isLocalH5Preview) {
    setPreviewOrderStatus(id, ORDER_STATUS.CLOSED)
    return
  }
  await post(`${ORDER_API_PREFIX}/close/${encodeURIComponent(id)}`, undefined, { toast: false })
}

export function courseIdsFromCheckout(value?: string): string[] {
  if (!value)
    return []

  try {
    const ids = [...new Set(decodeURIComponent(value).split(','))]
    return ids.length <= MAX_ORDER_COURSES && ids.every(id => /^\d{1,32}$/.test(id)) ? ids : []
  }
  catch {
    return []
  }
}

export function openCheckout(courseIds: string[], source?: 'cart'): void {
  const ids = courseIdsFromCheckout(courseIds.join(','))
  if (!ids.length) {
    uni.showToast({ title: `请选择 1 至 ${MAX_ORDER_COURSES} 门课程`, icon: 'none' })
    return
  }

  const from = source === 'cart' ? '&source=cart' : ''
  uni.navigateTo({ url: `/pages/order/checkout?ids=${encodeURIComponent(ids.join(','))}${from}` })
}
