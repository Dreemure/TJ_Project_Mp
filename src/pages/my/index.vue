<script setup lang="ts">
import type { LearningItem } from '@/api/learning'
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { logout } from '@/api/auth'
import { fetchAllMyLearning } from '@/api/learning'
import { ORDER_STATUS } from '@/api/order'
import { getCurrentUser } from '@/api/user'
import CourseCover from '@/components/CourseCover.vue'
import { isLocalH5Preview } from '@/preview/mode'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const avatarFailed = ref(false)
const loggingOut = ref(false)
const learningState = ref<'loading' | 'ready' | 'error'>('loading')
const activeCourses = ref<LearningItem[]>([])
const finishedCourses = ref<LearningItem[]>([])
let refreshVersion = 0

const name = computed(() => user.userInfo?.name || (user.canViewAccount ? '学员' : '登录天机学堂'))
const recentCourse = computed(() => [...activeCourses.value, ...finishedCourses.value]
  .filter(item => item.latestLearnTime && !item.expired)
  .sort((a, b) => (b.latestLearnTime ?? '').localeCompare(a.latestLearnTime ?? ''))[0])

const orders = [
  { label: '待支付', icon: 'clock', status: ORDER_STATUS.PENDING_PAY },
  { label: '已支付', icon: 'coupon', status: ORDER_STATUS.PAID },
  { label: '已报名', icon: 'checkmark-circle', status: ORDER_STATUS.ENROLLED },
  { label: '已关闭', icon: 'close-circle', status: ORDER_STATUS.CLOSED },
]
const resources = [
  { label: '我的收藏', icon: 'star', url: '/pages/my/favorites' },
  { label: '学习助手', icon: 'chat', url: '/pages/assistant/index' },
  { label: '个人资料', icon: 'setting', url: '/pages/my/profile' },
]

async function refreshDashboard(): Promise<void> {
  const version = ++refreshVersion
  if (!user.canViewAccount) {
    activeCourses.value = []
    finishedCourses.value = []
    return
  }

  learningState.value = 'loading'
  const [profile, courses] = await Promise.allSettled([getCurrentUser(), fetchAllMyLearning()])
  if (version !== refreshVersion || !user.canViewAccount)
    return

  if (profile.status === 'fulfilled') {
    if (user.userInfo?.icon !== profile.value.icon)
      avatarFailed.value = false
    user.setUserInfo(profile.value)
  }
  if (courses.status === 'fulfilled') {
    activeCourses.value = courses.value.learning
    finishedCourses.value = courses.value.finished
    learningState.value = 'ready'
  }
  else {
    learningState.value = 'error'
  }
}

function openLogin(): void {
  uni.navigateTo({ url: '/pages/login/index' })
}

function openAccountPage(url: string): void {
  if (user.canViewAccount)
    uni.navigateTo({ url })
  else
    openLogin()
}

function openOrders(status?: number): void {
  openAccountPage(status ? `/pages/order/index?status=${status}` : '/pages/order/index')
}

function continueLearning(): void {
  if (recentCourse.value)
    openAccountPage(`/pages/learning/study?courseId=${encodeURIComponent(recentCourse.value.courseId)}`)
}

function requestLogout(): void {
  if (loggingOut.value)
    return
  uni.showModal({
    title: '退出登录',
    content: '退出后需要重新登录才能查看课程和订单。',
    confirmText: '退出',
    success: ({ confirm }) => {
      if (confirm)
        void signOut()
    },
  })
}

async function signOut(): Promise<void> {
  loggingOut.value = true
  ++refreshVersion
  try {
    await logout({ refreshToken: user.refreshToken || undefined })
    uni.showToast({ title: '已退出登录', icon: 'none' })
  }
  catch {
    uni.showToast({ title: '本机已退出，服务端退出请求失败', icon: 'none' })
  }
  finally {
    user.clear()
    activeCourses.value = []
    finishedCourses.value = []
    loggingOut.value = false
  }
}

onShow(refreshDashboard)
</script>

<template>
  <view class="page">
    <NavBar title="我的" :show-back="false" />
    <view class="mp-content fx-col gap-20rpx px-24rpx pb-52rpx pt-20rpx">
      <button
        class="profile-card w-full flex items-center gap-20rpx rounded-28rpx px-26rpx py-30rpx text-left"
        @click="openAccountPage('/pages/my/profile')"
      >
        <view class="h-96rpx w-96rpx shrink-0 fx-ct overflow-hidden rounded-full bg-main text-white">
          <image
            v-if="user.userInfo?.icon && !avatarFailed"
            class="h-full w-full"
            :src="user.userInfo.icon"
            mode="aspectFill"
            @error="avatarFailed = true"
          />
          <text v-else class="t-36 t-bold">{{ user.canViewAccount ? name.slice(0, 1) : '学' }}</text>
        </view>
        <view class="min-w-0 flex-1 fx-col gap-5rpx">
          <text class="t-ellipsis text-34rpx font-700">{{ name }}</text>
          <text class="t-24 text-ink-2">
            {{ isLocalH5Preview ? 'H5 演示账号' : user.canViewAccount ? '查看个人资料' : '登录后同步课程与订单' }}
          </text>
        </view>
        <u-icon name="arrow-right" size="28" />
      </button>

      <view class="card-pad">
        <view class="fx-between">
          <text class="t-32 t-bold">我的订单</text>
          <button class="min-h-56rpx px-8rpx t-24 text-main" @click="openOrders()">
            全部订单
          </button>
        </view>
        <view class="mt-10rpx grid grid-cols-4">
          <button
            v-for="item in orders"
            :key="item.status"
            class="min-h-110rpx fx-col items-center justify-center gap-8rpx rounded-18rpx t-24"
            hover-class="bg-surface-2"
            @click="openOrders(item.status)"
          >
            <view class="h-48rpx w-48rpx fx-ct rounded-16rpx bg-main-soft">
              <u-icon :name="item.icon" size="30" color="#b94735" />
            </view>
            <text>{{ item.label }}</text>
          </button>
        </view>
      </view>

      <view class="card-pad">
        <view class="fx-between">
          <text class="t-32 t-bold">我的学习</text>
          <button class="min-h-56rpx px-8rpx t-24 text-main" @click="openAccountPage('/pages/learning/index')">
            我的课程
          </button>
        </view>
        <view v-if="user.canViewAccount && learningState === 'ready'" class="fx-col gap-16rpx pt-8rpx">
          <button
            v-if="recentCourse"
            class="w-full flex items-center gap-16rpx rounded-18rpx bg-surface-2 p-14rpx text-left"
            @click="continueLearning"
          >
            <view class="h-98rpx w-136rpx shrink-0 overflow-hidden rounded-12rpx">
              <CourseCover :course-id="recentCourse.courseId" :src="recentCourse.coverUrl" />
            </view>
            <view class="min-w-0 flex-1 fx-col gap-8rpx">
              <text class="t-ellipsis t-26 t-bold">{{ recentCourse.courseName }}</text>
              <text class="t-22 text-ink-2">继续学习 · 已学 {{ recentCourse.progressPercent }}%</text>
            </view>
            <u-icon name="arrow-right" size="26" />
          </button>
          <view class="flex gap-12rpx">
            <view class="flex-1 rounded-16rpx bg-surface-2 p-16rpx">
              <text class="t-30 t-bold">{{ activeCourses.length }}</text>
              <text class="ml-10rpx t-24 text-ink-2">在学</text>
            </view>
            <view class="flex-1 rounded-16rpx bg-surface-2 p-16rpx">
              <text class="t-30 t-bold">{{ finishedCourses.length }}</text>
              <text class="ml-10rpx t-24 text-ink-2">已学完</text>
            </view>
          </view>
        </view>
        <text v-else-if="!user.canViewAccount" class="block py-14rpx t-26 text-ink-2">登录后可以查看学习进度。</text>
        <view v-else-if="learningState === 'error'" class="fx-between">
          <text class="t-26 text-ink-2">学习进度加载失败</text>
          <button class="min-h-56rpx px-8rpx t-26 text-main" @click="refreshDashboard">
            重试
          </button>
        </view>
        <text v-else class="block py-14rpx t-26 text-ink-2">正在加载学习记录…</text>
      </view>

      <view class="card px-24rpx">
        <button
          v-for="(item, index) in resources"
          :key="item.url"
          class="min-h-88rpx w-full flex items-center gap-16rpx text-left t-28"
          :class="{ 'border-t border-border': index > 0 }"
          hover-class="bg-surface-2"
          @click="openAccountPage(item.url)"
        >
          <u-icon :name="item.icon" size="34" />
          <text class="flex-1">{{ item.label }}</text>
          <u-icon name="arrow-right" size="26" />
        </button>
      </view>

      <button
        v-if="user.isLoggedIn"
        class="card min-h-78rpx w-full t-28 text-danger"
        :disabled="loggingOut"
        @click="requestLogout"
      >
        {{ loggingOut ? '正在退出…' : '退出登录' }}
      </button>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.profile-card {
  background: linear-gradient(120deg, #ffede4 0%, #fff7ee 100%);
}
</style>
