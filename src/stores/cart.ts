import type { CartItem } from '@/api/cart'
import type { CourseCard } from '@/api/course'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { addCourseToCart, deleteCartItems, fetchCart } from '@/api/cart'
import { isLocalH5Preview } from '@/preview/mode'
import { useUserStore } from '@/stores/user'
import { getStorage, setStorage } from '@/utils/storage'

const PREVIEW_SCOPE = 'preview'
const PREVIEW_CART_KEY = 'mp:cart:preview'
const SELECTION_PREFIX = 'mp:cart:selection:'

function readStoredArray<T>(key: string): T[] {
  const value = getStorage<unknown>(key)
  return Array.isArray(value) ? value : []
}

export const useCartStore = defineStore('cart', () => {
  const user = useUserStore()
  const scope = computed(() => {
    if (isLocalH5Preview)
      return PREVIEW_SCOPE
    if (!user.isLoggedIn)
      return ''
    return user.userInfo?.id ? `account:${user.userInfo.id}` : 'session'
  })
  const selectionKey = computed(() => {
    if (scope.value === PREVIEW_SCOPE || scope.value.startsWith('account:'))
      return SELECTION_PREFIX + scope.value
    return ''
  })

  const rows = ref<CartItem[]>([])
  const selectedIds = ref<string[]>([])
  const loading = ref(false)
  const loadError = ref('')
  let refreshVersion = 0

  const available = computed(() => rows.value.filter(item => !item.expired))
  const selected = computed(() => available.value.filter(item => selectedIds.value.includes(item.courseId)))
  const allSelected = computed(() => available.value.length > 0 && selected.value.length === available.value.length)
  const total = computed(() => selected.value.reduce((sum, item) => sum + item.price, 0))

  watch(scope, (current) => {
    refreshVersion++
    rows.value = current === PREVIEW_SCOPE ? readStoredArray<CartItem>(PREVIEW_CART_KEY) : []
    selectedIds.value = selectionKey.value ? readStoredArray<string>(selectionKey.value) : []
    loading.value = false
    loadError.value = ''
  }, { immediate: true, flush: 'sync' })

  function updateSelection(ids: string[]): void {
    selectedIds.value = ids
    if (selectionKey.value)
      setStorage(selectionKey.value, ids)
  }

  function setRows(items: CartItem[]): void {
    rows.value = items
    const eligible = new Set(items.filter(item => !item.expired).map(item => item.courseId))
    updateSelection(selectedIds.value.filter(id => eligible.has(id)))
    if (scope.value === PREVIEW_SCOPE)
      setStorage(PREVIEW_CART_KEY, rows.value)
  }

  async function refresh(): Promise<void> {
    if (!user.isLoggedIn || isLocalH5Preview)
      return

    const version = ++refreshVersion
    loading.value = true
    loadError.value = ''
    try {
      const result = await fetchCart()
      if (version === refreshVersion)
        setRows(result)
    }
    catch (error) {
      if (version === refreshVersion)
        loadError.value = error instanceof Error ? error.message : '购物车加载失败'
    }
    finally {
      if (version === refreshVersion)
        loading.value = false
    }
  }

  function contains(courseId: string): boolean {
    return rows.value.some(item => item.courseId === courseId)
  }

  function isSelected(courseId: string): boolean {
    return selectedIds.value.includes(courseId)
  }

  function toggle(courseId: string): void {
    if (!available.value.some(item => item.courseId === courseId))
      return
    updateSelection(isSelected(courseId)
      ? selectedIds.value.filter(id => id !== courseId)
      : [...selectedIds.value, courseId])
  }

  function toggleAll(): void {
    updateSelection(allSelected.value ? [] : available.value.map(item => item.courseId))
  }

  async function add(course: Pick<CourseCard, 'id' | 'name' | 'coverUrl' | 'price'>): Promise<void> {
    if (contains(course.id))
      return

    if (isLocalH5Preview) {
      const item: CartItem = {
        id: course.id,
        courseId: course.id,
        name: course.name,
        coverUrl: course.coverUrl,
        price: course.price,
        expired: false,
      }
      setRows([item, ...rows.value])
      toggle(course.id)
      return
    }

    if (!user.isLoggedIn)
      return
    const account = scope.value
    await addCourseToCart(course.id)
    if (account !== scope.value)
      return
    if (!isSelected(course.id))
      updateSelection([...selectedIds.value, course.id])
    await refresh()
  }

  async function removeMany(courseIds: string[], silent = false): Promise<void> {
    const items = rows.value.filter(item => courseIds.includes(item.courseId))
    if (items.length === 0)
      return

    const account = scope.value
    const ids = items.map(item => item.id)
    try {
      for (let offset = 0; offset < ids.length && account === scope.value; offset += 20) {
        const batch = ids.slice(offset, offset + 20)
        if (!isLocalH5Preview)
          await deleteCartItems(batch, silent)
        if (account === scope.value)
          setRows(rows.value.filter(item => !batch.includes(item.id)))
      }
    }
    finally {
      if (account === scope.value)
        await refresh()
    }
  }

  return {
    rows,
    available,
    selected,
    allSelected,
    total,
    loading,
    loadError,
    refresh,
    contains,
    isSelected,
    toggle,
    toggleAll,
    add,
    removeMany,
  }
})
