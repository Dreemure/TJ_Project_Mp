<script setup lang="ts">
import type { OrderView } from '@/api/order'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { cancelOrder, fetchOrder, formatOrderAmount, isCompletedOrder, ORDER_STATUS, orderStatusLabel } from '@/api/order'
import NavBar from '@/components/NavBar.vue'
import OrderCourseRow from '@/components/OrderCourseRow.vue'
import SignInRequired from '@/components/SignInRequired.vue'
import TjLoading from '@/components/TjLoading.vue'
import { isLocalH5Preview } from '@/preview/mode'
import { useUserStore } from '@/stores/user'
import { formatTime } from '@/utils/datetime'

const user = useUserStore()
const id = ref('')
const order = ref<OrderView>()
const loading = ref(false)
const cancelling = ref(false)
const errorMessage = ref('')
const actionError = ref('')
const pending = computed(() => order.value?.status === ORDER_STATUS.PENDING_PAY)
const completed = computed(() => order.value ? isCompletedOrder(order.value.status) : false)

onLoad((query) => {
  id.value = query?.id ?? ''
})
onShow(() => void loadOrder())

async function loadOrder(): Promise<void> {
  if (!user.canViewAccount || loading.value)
    return
  if (!id.value) {
    errorMessage.value = '未找到订单编号'
    return
  }

  errorMessage.value = ''
  loading.value = true
  try {
    order.value = await fetchOrder(id.value)
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '订单详情加载失败'
  }
  finally {
    loading.value = false
  }
}

async function closeCurrentOrder(): Promise<void> {
  if (!pending.value || cancelling.value || loading.value)
    return

  cancelling.value = true
  actionError.value = ''
  try {
    await cancelOrder(id.value)
    if (order.value)
      order.value = { ...order.value, status: ORDER_STATUS.CLOSED, message: '' }
    await loadOrder()
  }
  catch (error) {
    actionError.value = error instanceof Error ? error.message : '关闭订单失败'
  }
  finally {
    cancelling.value = false
  }
}

function confirmCancel(): void {
  if (cancelling.value)
    return

  uni.showModal({
    title: '关闭这笔订单？',
    content: '关闭后可重新选择课程报名。',
    confirmText: '关闭订单',
    success: ({ confirm }) => {
      if (confirm)
        void closeCurrentOrder()
    },
  })
}

function openPay(): void {
  uni.navigateTo({ url: `/pages/order/result?id=${encodeURIComponent(id.value)}` })
}

function openCourse(courseId: string): void {
  if (courseId)
    uni.navigateTo({ url: `/pages/course/detail?id=${encodeURIComponent(courseId)}` })
}

function openLearning(): void {
  uni.navigateTo({ url: '/pages/learning/index' })
}

function copyOrderId(): void {
  uni.setClipboardData({ data: id.value })
}
</script>

<template>
  <view class="page pb-178rpx">
    <NavBar title="订单详情" />
    <view class="mx-auto max-w-36rem px-28rpx pt-24rpx">
      <SignInRequired v-if="!user.canViewAccount" message="登录后可查看订单详情" />
      <view v-else-if="!order && !errorMessage" class="rounded-24rpx bg-surface px-26rpx py-20rpx">
        <!--
          仅在尚无订单数据且未报错时展示整页载入态（涵盖首次进页与失败后点“重新加载”）：
          已有 order 时，onShow 切回前台或取消订单后触发 loadOrder() 会直接静默刷新，
          不再把整页内容切回 Loading 导致闪屏。
        -->
        <TjLoading variant="page" text="正在加载订单…" />
      </view>
      <view v-else-if="errorMessage || !order" class="rounded-24rpx bg-surface px-26rpx py-56rpx text-center">
        <text class="block text-28rpx text-ink-2">{{ errorMessage || '订单信息暂不可用' }}</text>
        <button
          v-if="errorMessage && id"
          class="mx-auto mt-18rpx w-fit rounded-full bg-surface-2 px-28rpx text-26rpx text-ink"
          @click="loadOrder"
        >
          重新加载
        </button>
      </view>

      <template v-else>
        <view class="rounded-24rpx bg-[#fff0e7] px-28rpx py-30rpx">
          <text class="block text-38rpx text-[#823921] font-700">{{ orderStatusLabel(order) }}</text>
          <text v-if="pending" class="mt-8rpx block text-26rpx text-[#603f35]">完成支付后即可开始学习。</text>
          <text v-else-if="completed" class="mt-8rpx block text-26rpx text-[#603f35]">已开通的课程可在「我的课程」查看。</text>
          <text v-if="isLocalH5Preview" class="mt-10rpx block text-23rpx text-[#603f35]">本地演示订单</text>
        </view>

        <view class="mt-20rpx rounded-24rpx bg-surface px-24rpx py-22rpx">
          <text class="mb-7rpx block text-30rpx text-ink font-700">课程清单</text>
          <OrderCourseRow
            v-for="course in order.details"
            :key="course.id || course.courseId"
            class="border-b border-border last:border-0"
            :course-id="course.courseId"
            :name="course.name"
            :cover-url="course.coverUrl"
            :price="course.price"
            @click="openCourse(course.courseId)"
          />
          <text v-if="!order.details.length" class="block py-16rpx text-26rpx text-ink-2">暂无课程明细</text>
        </view>

        <view class="mt-20rpx rounded-24rpx bg-surface px-24rpx py-22rpx space-y-14rpx">
          <text class="block text-30rpx text-ink font-700">订单信息</text>
          <view class="fx-between gap-12rpx text-26rpx">
            <text class="shrink-0 text-ink-2">订单编号</text>
            <view class="flex min-w-0 items-center justify-end gap-10rpx">
              <text class="break-all text-right text-ink">{{ order.id }}</text>
              <button class="shrink-0 rounded-full bg-surface-2 px-12rpx text-22rpx text-ink" @click="copyOrderId">
                复制
              </button>
            </view>
          </view>
          <view v-if="order.createTime" class="fx-between gap-12rpx text-26rpx">
            <text class="text-ink-2">下单时间</text>
            <text class="text-ink">{{ formatTime(order.createTime) }}</text>
          </view>
          <view v-if="order.payTime" class="fx-between gap-12rpx text-26rpx">
            <text class="text-ink-2">支付时间</text>
            <text class="text-ink">{{ formatTime(order.payTime) }}</text>
          </view>
          <view v-if="order.closeTime" class="fx-between gap-12rpx text-26rpx">
            <text class="text-ink-2">关闭时间</text>
            <text class="text-ink">{{ formatTime(order.closeTime) }}</text>
          </view>
        </view>

        <view class="mt-20rpx rounded-24rpx bg-surface px-24rpx py-22rpx space-y-14rpx">
          <view class="fx-between gap-12rpx text-26rpx">
            <text class="text-ink-2">课程总额</text>
            <text class="text-ink">{{ formatOrderAmount(order.totalAmount) }}</text>
          </view>
          <view v-if="order.discountAmount > 0" class="fx-between gap-12rpx text-26rpx">
            <text class="text-ink-2">已优惠</text>
            <text class="text-ink">−{{ formatOrderAmount(order.discountAmount) }}</text>
          </view>
          <view class="fx-between gap-12rpx border-t border-border pt-12rpx text-27rpx">
            <text class="text-ink">{{ pending ? '待支付' : '订单金额' }}</text>
            <text class="text-34rpx text-danger font-700">{{ formatOrderAmount(order.realAmount) }}</text>
          </view>
        </view>
        <text v-if="actionError" class="mt-16rpx block text-26rpx text-danger">{{ actionError }}</text>
      </template>
    </view>
    <view
      v-if="user.canViewAccount && !errorMessage && (completed || pending)"
      class="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface"
    >
      <view class="mx-auto max-w-36rem flex gap-18rpx px-28rpx pt-18rpx pb-[calc(18rpx+env(safe-area-inset-bottom))]">
        <button
          v-if="pending"
          class="h-80rpx flex-1 rounded-full bg-surface-2 text-29rpx text-ink disabled:op-55"
          :loading="cancelling"
          :disabled="cancelling || loading"
          @click="confirmCancel"
        >
          关闭订单
        </button>
        <button v-if="pending" class="btn-accent flex-1 disabled:op-55" :disabled="cancelling || loading" @click="openPay">
          去支付
        </button>
        <button v-else class="btn-accent flex-1" @click="openLearning">
          去学习
        </button>
      </view>
    </view>
  </view>
</template>
