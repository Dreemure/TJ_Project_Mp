import { get, post, request } from '@/utils/request'
import { CART_API_PREFIX } from './prefix'

export interface CartItem {
  id: string
  courseId: string
  name: string
  coverUrl: string
  price: number
  expired: boolean
}

export function fetchCart(): Promise<CartItem[]> {
  return get<CartItem[]>(CART_API_PREFIX, undefined, { toast: false })
}

export function addCourseToCart(courseId: string): Promise<null> {
  return post<null>(CART_API_PREFIX, { courseId })
}

export function deleteCartItems(ids: string[], silent = false): Promise<null> {
  return request<null>(CART_API_PREFIX, {
    method: 'DELETE',
    params: { ids: ids.join(',') },
    toast: !silent,
  })
}
