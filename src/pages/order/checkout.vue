<script setup lang="ts">
import type { CourseDetail } from '@/api/course'
import { onLoad, onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { courseMeta, fetchCourseDetail } from '@/api/course'
import { courseIdsFromCheckout, formatOrderAmount, submitCourseOrder } from '@/api/order'
import NavBar from '@/components/NavBar.vue'
import OrderCourseRow from '@/components/OrderCourseRow.vue'
import SignInRequired from '@/components/SignInRequired.vue'
import TjLoading from '@/components/TjLoading.vue'
import { readPreviewCourses } from '@/preview/account'
import { isLocalH5Preview } from '@/preview/mode'
import { useCartStore } from '@/stores/cart'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const cart = useCartStore()
const courseIds = ref<string[]>([])
const fromCart = ref(false)
const courses = ref<CourseDetail[]>([])
const loading = ref(true)
const loadError = ref('')
const submitError = ref('')
const submitting = ref(false)
const orderId = ref('')
const total = computed(() => courses.value.reduce((sum, course) => sum + course.price, 0))
const owned = computed(() => {
  const localIds = isLocalH5Preview ? new Set(readPreviewCourses().map(item => item.courseId)) : null
  return courses.value.filter(course => localIds?.has(course.id) ?? course.purchased)
})
const blockedReason = computed(() => {
  if (owned.value.length) {
    const names = owned.value.map(course => course.name).join('、')
    return `已报名 ${names}，请返回调整所选课程。`
  }
  return courses.value.length > 1 && total.value === 0 ? '免费课程请逐门报名。' : ''
})

onLoad((query) => {
  courseIds.value = courseIdsFromCheckout(query?.ids)
  fromCart.value = query?.source === 'cart'
})
onShow(() => {
  if (user.canViewAccount && !orderId.value)
    void loadCourses()
})

async function loadCourses(): Promise<void> {
  loadError.value = ''
  if (!courseIds.value.length) {
    loading.value = false
    loadError.value = '请先选择要报名的课程'
    return
  }

  loading.value = true
  try {
    courses.value = await Promise.all(courseIds.value.map(fetchCourseDetail))
  }
  catch {
    loadError.value = '有课程暂时无法结算，请返回核对或重试'
  }
  finally {
    loading.value = false
  }
}

function openResult(id: string): void {
  uni.redirectTo({ url: `/pages/order/result?id=${encodeURIComponent(id)}` })
}

async function submit(): Promise<void> {
  if (orderId.value) {
    openResult(orderId.value)
    return
  }
  if (!user.canViewAccount || submitting.value || !courses.value.length || blockedReason.value)
    return

  submitError.value = ''
  submitting.value = true
  try {
    const order = await submitCourseOrder(courses.value)
    orderId.value = order.id
    if (fromCart.value) {
      try {
        await cart.removeMany(courseIds.value)
      }
      catch {
        // 购物车可在下次打开时同步。已生成的订单仍需显示。
      }
    }
    openResult(order.id)
  }
  catch (error) {
    submitError.value = error instanceof Error ? error.message : '下单失败，请稍后重试'
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <view class="page pb-180rpx">
    <NavBar title="确认订单" />
    <view class="mx-auto max-w-36rem px-28rpx pt-24rpx">
      <SignInRequired v-if="!user.canViewAccount" message="登录后即可提交课程订单" />

      <view v-else-if="loading" class="card-pad">
        <TjLoading variant="page" text="正在核对课程…" subtext="确认价格与订单信息" />
      </view>

      <view v-else-if="loadError" class="card-pad text-center">
        <text class="my-20rpx block text-ink-2">{{ loadError }}</text>
        <button
          v-if="courseIds.length"
          class="mx-auto my-20rpx rounded-full bg-surface-2 px-35rpx py-5rpx text-ink font-600"
          @click="loadCourses"
        >
          重新加载
        </button>
      </view>

      <template v-else>
        <view v-if="isLocalH5Preview" class="mb-22rpx rounded-14rpx bg-[#fff2e8] px-22rpx py-16rpx text-24rpx text-[#813920]">
          本地演示订单保存在此浏览器，支付操作为模拟。
        </view>
        <view class="card-pad !rounded-24rpx">
          <view class="fx-between mb-7rpx">
            <text class="text-33rpx text-ink font-700">报名课程</text>
            <text class="text-24rpx text-ink-2">{{ courses.length }} 门</text>
          </view>
          <OrderCourseRow
            v-for="course in courses"
            :key="course.id"
            class="border-b border-border last:border-0"
            :course-id="course.id"
            :name="course.name"
            :cover-url="course.coverUrl"
            :price="course.price"
            :summary="courseMeta(course)"
          />
        </view>
        <view class="card-pad !rounded-24rpx mt-20rpx space-y-14rpx">
          <view class="fx-between gap-12rpx">
            <text class="text-26rpx text-ink-2">课程金额</text>
            <text class="text-27rpx text-ink">{{ formatOrderAmount(total) }}</text>
          </view>
          <view class="fx-between gap-12rpx">
            <text class="text-26rpx text-ink-2">学习入口</text>
            <text class="text-27rpx text-ink">我的课程</text>
          </view>
        </view>
        <text v-if="blockedReason" class="mt-22rpx block text-26rpx text-danger">
          {{ blockedReason }}
        </text>
        <text v-else-if="submitError" class="mt-22rpx block text-26rpx text-danger">
          {{ submitError }}
        </text>
      </template>
    </view>

    <view
      v-if="user.canViewAccount && !loading && !loadError"
      class="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-surface"
    >
      <view class="fx-between mx-auto max-w-36rem gap-20rpx px-28rpx pt-20rpx pb-[calc(20rpx+env(safe-area-inset-bottom))]">
        <view>
          <text class="block text-24rpx text-ink-2">预计合计</text>
          <text class="text-36rpx text-danger font-700">{{ formatOrderAmount(total) }}</text>
        </view>
        <button
          class="btn-accent min-w-220rpx px-30rpx disabled:op-55"
          :disabled="submitting || (!orderId && Boolean(blockedReason))"
          :loading="submitting"
          @click="submit"
        >
          {{ orderId ? '查看订单' : total ? '提交订单' : '确认报名' }}
        </button>
      </view>
    </view>
  </view>
</template>
