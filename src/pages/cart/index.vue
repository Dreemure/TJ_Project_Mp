<script setup lang="ts">
import type { CartItem } from '@/api/cart'
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { formatPrice } from '@/api/course'
import { openCheckout } from '@/api/order'
import CourseCover from '@/components/CourseCover.vue'
import SignInRequired from '@/components/SignInRequired.vue'
import TjEmpty from '@/components/TjEmpty.vue'
import TjIcon from '@/components/TjIcon.vue'
import TjSkeleton from '@/components/TjSkeleton.vue'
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

    <view v-else class="cart-content mx-auto max-w-36rem px-24rpx pt-24rpx">
      <!-- 页头 -->
      <view class="mb-22rpx flex items-center gap-16rpx px-2rpx">
        <view class="h-68rpx w-68rpx shrink-0 fx-ct rounded-20rpx bg-main-soft">
          <TjIcon name="cart" :size="21" color="#b94735" />
        </view>
        <view class="min-w-0 flex-1">
          <view class="text-38rpx font-700 leading-tight text-ink">
            购课清单
          </view>
          <text v-if="!cart.loading && !cart.loadError" class="mt-2rpx block text-24rpx text-ink-2">
            共 {{ cart.rows.length }} 门课程
          </text>
        </view>
        <button
          class="shrink-0 flex items-center gap-4rpx rounded-full bg-surface px-22rpx py-10rpx text-24rpx font-600 text-main"
          @click="browseCourses"
        >
          逛课程
          <TjIcon name="right" :size="12" color="#b94735" />
        </button>
      </view>

      <!-- 加载失败 -->
      <view v-if="cart.loadError" class="mb-20rpx flex items-center gap-14rpx rounded-20rpx bg-surface p-22rpx">
        <TjIcon name="info" :size="18" color="#e19a30" />
        <text class="min-w-0 flex-1 text-26rpx text-ink-2">{{ cart.loadError }}</text>
        <button class="shrink-0 text-24rpx font-600 text-main" @click="cart.refresh">
          重试
        </button>
      </view>

      <!-- 加载中 -->
      <view v-if="cart.loading && cart.rows.length === 0" class="flex flex-col gap-18rpx">
        <TjSkeleton :rows="2" />
        <TjSkeleton :rows="2" />
      </view>

      <!-- 空态 -->
      <view v-else-if="!cart.loadError && cart.rows.length === 0" class="rounded-24rpx bg-surface">
        <TjEmpty icon="cart" text="购物车还是空的" action-text="去逛逛" @action="browseCourses">
          <text class="text-24rpx text-ink-2">喜欢的课程可以先加入购物车</text>
        </TjEmpty>
      </view>

      <!-- 可结算 -->
      <view v-if="cart.available.length > 0" class="mt-20rpx overflow-hidden rounded-24rpx bg-surface px-20rpx">
        <view v-if="unavailable.length > 0 || cart.selected.length > 1" class="flex items-center justify-between px-6rpx pt-22rpx">
          <text class="text-26rpx font-650 text-ink">
            可结算
          </text>
          <button v-if="cart.selected.length > 1" class="flex items-center gap-4rpx text-22rpx text-ink-2" @click="removeSelected">
            <TjIcon name="trash" :size="12" color="#999999" />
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
            <TjIcon
              :name="cart.isSelected(item.courseId) ? 'checkbox-filled' : 'circle'"
              :size="22"
              :color="cart.isSelected(item.courseId) ? '#b94735' : '#c0c4cc'"
            />
          </button>
          <view class="min-w-0 flex flex-1 items-center gap-18rpx" @click="viewCourse(item.courseId)">
            <view class="h-112rpx w-164rpx shrink-0 overflow-hidden rounded-14rpx">
              <CourseCover :src="item.coverUrl" :course-id="item.courseId" />
            </view>
            <view class="min-w-0 flex-1">
              <text class="block text-28rpx font-600 leading-snug text-ink t-ellipsis-2">{{ item.name }}</text>
              <text class="mt-13rpx block text-28rpx font-700 text-main">{{ formatPrice(item.price) }}</text>
            </view>
          </view>
          <button class="shrink-0 px-6rpx py-14rpx text-22rpx text-ink-2" @click="confirmRemove([item.courseId])">
            移出
          </button>
        </view>
      </view>

      <!-- 已失效 -->
      <view v-if="unavailable.length > 0" class="mt-20rpx overflow-hidden rounded-24rpx bg-surface px-20rpx pb-4rpx">
        <view class="flex items-center justify-between px-6rpx pt-22rpx">
          <text class="text-26rpx font-650 text-ink">
            已失效
          </text>
          <button
            class="flex items-center gap-4rpx text-22rpx text-ink-2"
            @click="confirmRemove(unavailable.map(item => item.courseId))"
          >
            <TjIcon name="trash" :size="12" color="#999999" />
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

    <!-- 结算栏：贴合标签栏上方，安全区由标签栏让出 -->
    <view v-if="user.canViewAccount && cart.available.length > 0" class="cart-footer fixed inset-x-0 z-20 border-t border-solid border-border bg-surface">
      <view class="mx-auto max-w-36rem flex items-center gap-18rpx px-24rpx py-14rpx">
        <button class="flex shrink-0 items-center gap-10rpx text-24rpx text-ink" :aria-pressed="cart.allSelected" @click="cart.toggleAll">
          <TjIcon
            :name="cart.allSelected ? 'checkbox-filled' : 'circle'"
            :size="22"
            :color="cart.allSelected ? '#b94735' : '#c0c4cc'"
          />
          全选
        </button>
        <view class="min-w-0 flex flex-1 items-center justify-end gap-10rpx">
          <TjIcon name="cart" :size="18" color="#b94735" />
          <view class="text-right">
            <text class="block text-20rpx text-ink-2">
              合计
            </text>
            <text class="block text-32rpx font-700 text-main">{{ totalLabel }}</text>
          </view>
        </view>
        <button
          class="checkout-button min-w-176rpx shrink-0 btn-main px-22rpx text-26rpx"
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
  padding-bottom: calc(152rpx + env(safe-area-inset-bottom));
}

.cart-footer {
  bottom: var(--window-bottom, 0px);
}

.checkout-button[disabled] {
  background-color: var(--color-surface-2);
  color: var(--color-text-3);
}
</style>
