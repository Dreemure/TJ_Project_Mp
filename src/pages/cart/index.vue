<script setup lang="ts">
import type { CartItem } from '@/api/cart'
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { formatPrice } from '@/api/course'
import { openCheckout } from '@/api/order'
import CourseCover from '@/components/CourseCover.vue'
import SignInRequired from '@/components/SignInRequired.vue'
import { useCartStore } from '@/stores/cart'
import { useUserStore } from '@/stores/user'

definePage({
  style: { enablePullDownRefresh: true },
})

const user = useUserStore()
const cart = useCartStore()
const removing = ref(false)
const unavailable = computed(() => cart.rows.filter(item => item.expired))
const selectedCourseIds = computed(() => cart.selected.map((item: CartItem) => item.courseId))
const totalLabel = computed(() => `¥${(cart.total / 100).toFixed(2)}`)

onShow(() => {
  void cart.refresh()
})

onPullDownRefresh(async () => {
  try {
    await cart.refresh()
  }
  finally {
    uni.stopPullDownRefresh()
  }
})

function browseCourses(): void {
  uni.switchTab({ url: '/pages/category/index' })
}

function viewCourse(id: string): void {
  uni.navigateTo({ url: `/pages/course/detail?id=${encodeURIComponent(id)}` })
}

function confirmRemove(ids: string[]): void {
  if (removing.value || ids.length === 0)
    return
  removing.value = true
  uni.showModal({
    title: '移出购物车',
    content: ids.length === 1 ? '确认移出这门课程？' : `确认移出选中的 ${ids.length} 门课程？`,
    confirmText: '移出',
    async success(result) {
      try {
        if (result.confirm)
          await cart.removeMany(ids)
      }
      catch {
        // 请求层已显示原因，条目会保留以便重试。
      }
      finally {
        removing.value = false
      }
    },
    fail() {
      removing.value = false
    },
  })
}

function checkout(): void {
  if (cart.selected.length === 0 || removing.value)
    return
  if (cart.selected.length > 20) {
    uni.showToast({ title: '单次最多结算 20 门课程', icon: 'none' })
    return
  }
  openCheckout(selectedCourseIds.value, 'cart')
}

function removeSelected(): void {
  confirmRemove(selectedCourseIds.value)
}
</script>

<template>
  <view class="page">
    <NavBar title="购物车" :show-back="false" />

    <SignInRequired v-if="!user.canViewAccount" message="登录后可查看购物车，并继续购买课程" />

    <view v-else class="cart-content mx-auto max-w-36rem px-24rpx pt-28rpx">
      <view class="mb-24rpx flex items-end justify-between gap-16rpx px-4rpx">
        <view>
          <view class="text-40rpx font-700 leading-tight text-ink">
            购课清单
          </view>
          <text v-if="!cart.loading && !cart.loadError" class="mt-8rpx block text-24rpx text-ink-2">
            共 {{ cart.rows.length }} 门课程
          </text>
        </view>
        <button class="shrink-0 rounded-full bg-surface px-22rpx py-9rpx text-24rpx font-600 text-main" @click="browseCourses">
          逛课程
        </button>
      </view>

      <view v-if="cart.loadError" class="mb-20rpx flex items-center justify-between gap-18rpx rounded-20rpx bg-surface p-24rpx">
        <text class="text-26rpx text-ink-2">{{ cart.loadError }}</text>
        <button class="shrink-0 text-24rpx font-600 text-main" @click="cart.refresh">
          重试
        </button>
      </view>

      <view v-if="cart.loading && cart.rows.length === 0" class="rounded-24rpx bg-surface p-48rpx text-center text-ink-2">
        正在加载购物车…
      </view>

      <view
        v-else-if="!cart.loadError && cart.rows.length === 0"
        class="flex flex-col items-center rounded-24rpx bg-surface px-32rpx py-64rpx text-center"
      >
        <view class="mb-24rpx h-104rpx w-104rpx flex items-center justify-center rounded-28rpx bg-surface-2">
          <image class="h-48rpx w-48rpx" src="/static/tabbar/cart-selected.png" aria-hidden="true" />
        </view>
        <text class="text-32rpx font-650 text-ink">购物车还是空的</text>
        <text class="mt-8rpx text-24rpx text-ink-2">喜欢的课程可以先加入购物车</text>
        <button class="mt-28rpx min-w-230rpx btn-main px-36rpx" @click="browseCourses">
          去挑课
        </button>
      </view>

      <view v-if="cart.available.length > 0" class="overflow-hidden rounded-24rpx bg-surface px-20rpx">
        <view v-if="unavailable.length > 0 || cart.selected.length > 1" class="flex items-center justify-between px-6rpx pt-22rpx">
          <text class="text-26rpx font-650 text-ink">
            可结算
          </text>
          <button v-if="cart.selected.length > 1" class="text-22rpx text-ink-2" @click="removeSelected">
            移出选中
          </button>
        </view>
        <view
          v-for="item in cart.available"
          :key="item.id"
          class="flex items-center gap-16rpx border-b border-solid border-border py-22rpx last:border-b-0"
        >
          <button
            class="h-52rpx w-48rpx flex shrink-0 items-center justify-center"
            :aria-pressed="cart.isSelected(item.courseId)"
            :aria-label="`${cart.isSelected(item.courseId) ? '取消选择' : '选择'}${item.name}`"
            @click="cart.toggle(item.courseId)"
          >
            <view
              class="h-36rpx w-36rpx flex items-center justify-center border-2 border-solid rounded-full text-22rpx text-white"
              :class="cart.isSelected(item.courseId) ? 'border-main bg-main' : 'border-ink-4'"
            >
              {{ cart.isSelected(item.courseId) ? '✓' : '' }}
            </view>
          </button>
          <view class="min-w-0 flex flex-1 items-center gap-18rpx" @click="viewCourse(item.courseId)">
            <view class="h-112rpx w-164rpx shrink-0 overflow-hidden rounded-14rpx">
              <CourseCover :src="item.coverUrl" :course-id="item.courseId" />
            </view>
            <view class="min-w-0 flex-1">
              <text class="block text-28rpx font-600 leading-snug text-ink t-ellipsis-2">{{ item.name }}</text>
              <text class="mt-13rpx block text-28rpx font-700 text-danger">{{ formatPrice(item.price) }}</text>
            </view>
          </view>
          <button class="shrink-0 px-6rpx py-14rpx text-22rpx text-ink-2" @click="confirmRemove([item.courseId])">
            移出
          </button>
        </view>
      </view>

      <view v-if="unavailable.length > 0" class="mt-20rpx overflow-hidden rounded-24rpx bg-surface px-20rpx pb-4rpx">
        <view class="flex items-center justify-between px-6rpx pt-22rpx">
          <text class="text-26rpx font-650 text-ink">
            已失效
          </text>
          <button class="text-22rpx text-ink-2" @click="confirmRemove(unavailable.map(item => item.courseId))">
            清理失效课程
          </button>
        </view>
        <view
          v-for="item in unavailable"
          :key="item.id"
          class="flex items-center gap-18rpx border-b border-solid border-border py-20rpx last:border-b-0"
        >
          <view class="h-92rpx w-144rpx shrink-0 overflow-hidden rounded-12rpx opacity-60">
            <CourseCover :src="item.coverUrl" :course-id="item.courseId" />
          </view>
          <view class="min-w-0 flex-1">
            <text class="block text-26rpx text-ink-2 t-ellipsis-2">{{ item.name }}</text>
            <text class="mt-8rpx block text-22rpx text-ink-3">暂不可购买</text>
          </view>
          <button class="shrink-0 px-6rpx py-14rpx text-22rpx text-ink-2" @click="confirmRemove([item.courseId])">
            移出
          </button>
        </view>
      </view>
    </view>

    <view v-if="user.canViewAccount && cart.available.length > 0" class="cart-footer fixed inset-x-0 z-20 border-t border-solid border-border bg-surface">
      <view class="mx-auto max-w-36rem flex items-center gap-18rpx px-24rpx py-16rpx">
        <button class="flex shrink-0 items-center gap-8rpx text-24rpx text-ink" :aria-pressed="cart.allSelected" @click="cart.toggleAll">
          <view
            class="h-36rpx w-36rpx flex items-center justify-center border-2 border-solid rounded-full text-22rpx text-white"
            :class="cart.allSelected ? 'border-main bg-main' : 'border-ink-4'"
          >
            {{ cart.allSelected ? '✓' : '' }}
          </view>
          全选
        </button>
        <view class="min-w-0 flex-1 text-right">
          <text class="block text-20rpx text-ink-2">
            合计
          </text>
          <text class="block text-30rpx font-700 text-danger">{{ totalLabel }}</text>
        </view>
        <button
          class="checkout-button min-w-170rpx shrink-0 btn-main px-22rpx text-26rpx"
          :disabled="cart.selected.length === 0 || removing"
          @click="checkout"
        >
          去结算{{ cart.selected.length ? ` (${cart.selected.length})` : '' }}
        </button>
      </view>
    </view>
  </view>
</template>

<style scoped lang="scss">
.cart-content {
  padding-bottom: calc(144rpx + env(safe-area-inset-bottom));
}

.cart-footer {
  bottom: var(--window-bottom, 0px);
}

.checkout-button[disabled] {
  background-color: var(--color-surface-2);
  color: var(--color-text-3);
}
</style>
