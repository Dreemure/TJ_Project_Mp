export const ORDER_STATUS = {
  PENDING_PAY: 1,
  PAID: 2,
  CLOSED: 3,
  FINISHED: 4,
  ENROLLED: 5,
  REFUNDING: 6,
} as const

export type OrderStatus = (typeof ORDER_STATUS)[keyof typeof ORDER_STATUS]
