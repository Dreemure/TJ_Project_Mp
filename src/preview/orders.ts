import type { CourseCard } from '@/api/course'
import type { CreateOrderResult, OrderStatus, OrderView } from '@/api/order'
import type { PageResult } from '@/api/types'
import { ORDER_STATUS } from '@/api/order-status'
import { getStorage, setStorage } from '@/utils/storage'
import { enrollPreviewCourse, readPreviewCourses } from './account'
import { isLocalH5Preview } from './mode'

const ORDERS_KEY = 'tj.h5-preview.orders'

interface SavedOrder {
  order: OrderView
  courses: CourseCard[]
}

function readOrders(): SavedOrder[] {
  if (!isLocalH5Preview)
    return []
  const saved = getStorage<unknown>(ORDERS_KEY)
  return Array.isArray(saved) ? saved as SavedOrder[] : []
}

export function listPreviewOrders(
  status: OrderStatus | undefined,
  pageNo: number,
  pageSize: number,
): PageResult<OrderView> {
  const list = readOrders()
    .map(entry => entry.order)
    .filter(order => status === undefined || order.status === status)

  return {
    list: list.slice((pageNo - 1) * pageSize, pageNo * pageSize),
    total: list.length,
    pageNo,
    pageSize,
  }
}

export function getPreviewOrder(id: string): OrderView {
  const found = readOrders().find(entry => entry.order.id === id)
  if (!found)
    throw new Error('订单不存在')
  return found.order
}

export function createPreviewOrder(courses: CourseCard[]): CreateOrderResult {
  if (!isLocalH5Preview)
    throw new Error('当前环境无法创建演示订单')

  const orders = readOrders()
  const enrolledIds = new Set(readPreviewCourses().map(item => item.courseId))
  for (const course of courses) {
    if (enrolledIds.has(course.id))
      throw new Error(`已报名《${course.name}》`)
  }

  const amount = courses.reduce((sum, course) => sum + course.price, 0)
  const needPay = amount > 0
  const status = needPay ? ORDER_STATUS.PENDING_PAY : ORDER_STATUS.ENROLLED
  const id = `demo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  const order: OrderView = {
    id,
    status,
    message: '',
    totalAmount: amount,
    realAmount: amount,
    discountAmount: 0,
    totalAmountText: (amount / 100).toFixed(2),
    realAmountText: (amount / 100).toFixed(2),
    payChannel: '',
    payOrderNo: null,
    createTime: new Date().toISOString(),
    payTime: null,
    closeTime: null,
    finishTime: null,
    details: courses.map(course => ({
      id: course.id,
      courseId: course.id,
      name: course.name,
      coverUrl: course.coverUrl,
      price: course.price,
      priceText: course.priceText,
      realPayAmount: course.price,
      validDuration: null,
      courseExpireTime: null,
      status,
    })),
  }

  if (!needPay)
    courses.forEach(enrollPreviewCourse)
  setStorage(ORDERS_KEY, [{ order, courses }, ...orders])
  return { ...order, needPay }
}

export function setPreviewOrderStatus(
  id: string,
  status: typeof ORDER_STATUS.PAID | typeof ORDER_STATUS.CLOSED,
): OrderView {
  const orders = readOrders()
  const entry = orders.find(item => item.order.id === id)
  if (!entry)
    throw new Error('订单不存在')
  if (entry.order.status !== ORDER_STATUS.PENDING_PAY)
    return entry.order

  const now = new Date().toISOString()
  const order = entry.order
  order.status = status
  order.details.forEach(detail => detail.status = status)
  if (status === ORDER_STATUS.PAID) {
    order.payChannel = '模拟支付'
    order.payTime = now
    entry.courses.forEach(enrollPreviewCourse)
  }
  else {
    order.closeTime = now
  }

  setStorage(ORDERS_KEY, orders)
  return order
}
