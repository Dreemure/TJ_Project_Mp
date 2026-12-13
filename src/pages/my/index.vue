<script setup lang="ts">
import type { LearningItem } from '@/api/learning'
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { logout } from '@/api/auth'
import { fetchAllMyLearning } from '@/api/learning'
import { ORDER_STATUS } from '@/api/order'
import { getCurrentUser } from '@/api/user'
import CourseCover from '@/components/CourseCover.vue'
import TjIcon from '@/components/TjIcon.vue'
import TjSkeleton from '@/components/TjSkeleton.vue'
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
  { label: '待支付', icon: 'wallet', status: ORDER_STATUS.PENDING_PAY },
  { label: '已支付', icon: 'checkbox', status: ORDER_STATUS.PAID },
  { label: '已报名', icon: 'medal', status: ORDER_STATUS.ENROLLED },
  { label: '已关闭', icon: 'close', status: ORDER_STATUS.CLOSED },
]
// uni-icons 没有 clock/coupon/checkmark-circle/close-circle 同名字形，改用语义接近的 wallet/checkbox/medal/close
const resources = [
  { label: '我的收藏', icon: 'star', url: '/pages/my/favorites' },
  { label: '学习助手', icon: 'chat', url: '/pages/assistant/index' },
  { label: '个人资料', icon: 'gear', url: '/pages/my/profile' },
]
// 原图标 'setting' 改为 uni-icons 实际字形 'gear'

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
      <!-- 用户卡：浅主色渐变，右侧入口进资料 -->
      <button
        class="profile-card w-full flex items-center gap-22rpx rounded-28rpx px-26rpx py-28rpx text-left"
        @click="openAccountPage('/pages/my/profile')"
      >
        <view class="profile-avatar h-100rpx w-100rpx shrink-0 fx-ct overflow-hidden rounded-full bg-surface">
          <image
            v-if="user.userInfo?.icon && !avatarFailed"
            class="h-full w-full"
            :src="user.userInfo.icon"
            mode="aspectFill"
            @error="avatarFailed = true"
          />
          <text v-else class="t-38 t-bold text-main">{{ user.canViewAccount ? name.slice(0, 1) : '学' }}</text>
        </view>
        <view class="min-w-0 flex-1 fx-col gap-6rpx">
          <text class="t-ellipsis text-34rpx font-700 text-ink">{{ name }}</text>
          <text class="t-24 text-ink-2">
            {{ isLocalH5Preview ? 'H5 演示账号' : user.canViewAccount ? '查看个人资料' : '登录后同步课程与订单' }}
          </text>
        </view>
        <view class="h-60rpx w-60rpx shrink-0 fx-ct rounded-full bg-surface">
          <TjIcon name="gear" :size="20" color="#b94735" />
        </view>
      </button>

      <!-- 订单状态 -->
      <view class="card-pad">
        <view class="fx-between">
          <text class="t-32 t-bold">我的订单</text>
          <button class="fx-ct min-h-56rpx gap-2rpx pl-10rpx pr-2rpx t-24 text-main" @click="openOrders()">
            全部订单
            <TjIcon name="right" :size="12" color="#b94735" />
          </button>
        </view>
        <view class="mt-12rpx grid grid-cols-4 gap-6rpx">
          <button
            v-for="item in orders"
            :key="item.status"
            class="min-h-118rpx fx-col items-center justify-center gap-10rpx rounded-18rpx t-24"
            hover-class="bg-surface-2"
            @click="openOrders(item.status)"
          >
            <view class="h-64rpx w-64rpx fx-ct rounded-full bg-main-soft">
              <TjIcon :name="item.icon" :size="20" color="#b94735" />
            </view>
            <text class="text-ink-2">{{ item.label }}</text>
          </button>
        </view>
      </view>

      <!-- 学习进度 -->
      <view class="card-pad">
        <view class="fx-between">
          <text class="t-32 t-bold">我的学习</text>
          <button
            class="fx-ct min-h-56rpx gap-2rpx pl-10rpx pr-2rpx t-24 text-main"
            @click="openAccountPage('/pages/learning/index')"
          >
            我的课程
            <TjIcon name="right" :size="12" color="#b94735" />
          </button>
        </view>
        <view v-if="user.canViewAccount && learningState === 'ready'" class="fx-col gap-16rpx pt-8rpx">
          <button
            v-if="recentCourse"
            class="w-full flex items-center gap-16rpx rounded-20rpx bg-surface-2 p-14rpx text-left"
            @click="continueLearning"
          >
            <view class="h-98rpx w-136rpx shrink-0 overflow-hidden rounded-12rpx">
              <CourseCover :course-id="recentCourse.courseId" :src="recentCourse.coverUrl" />
            </view>
            <view class="min-w-0 flex-1 fx-col gap-8rpx">
              <text class="t-ellipsis t-26 t-bold">{{ recentCourse.courseName }}</text>
              <text class="t-22 text-ink-2">继续学习 · 已学 {{ recentCourse.progressPercent }}%</text>
            </view>
            <TjIcon name="right" :size="14" color="#a8adb5" />
          </button>
          <view class="flex gap-12rpx">
            <view class="flex flex-1 items-center gap-14rpx rounded-20rpx bg-surface-2 p-16rpx">
              <view class="h-56rpx w-56rpx shrink-0 fx-ct rounded-16rpx bg-surface">
                <TjIcon name="list" :size="18" color="#b94735" />
              </view>
              <view class="fx-col">
                <text class="t-30 t-bold leading-none">{{ activeCourses.length }}</text>
                <text class="mt-4rpx t-22 text-ink-2">在学</text>
              </view>
            </view>
            <view class="flex flex-1 items-center gap-14rpx rounded-20rpx bg-surface-2 p-16rpx">
              <view class="h-56rpx w-56rpx shrink-0 fx-ct rounded-16rpx bg-surface">
                <TjIcon name="medal" :size="18" color="#b94735" />
              </view>
              <view class="fx-col">
                <text class="t-30 t-bold leading-none">{{ finishedCourses.length }}</text>
                <text class="mt-4rpx t-22 text-ink-2">已学完</text>
              </view>
            </view>
          </view>
        </view>
        <view v-else-if="!user.canViewAccount" class="mt-12rpx flex items-center gap-10rpx py-6rpx">
          <TjIcon name="locked" :size="15" color="#999999" />
          <text class="t-26 text-ink-2">登录后可以查看学习进度。</text>
        </view>
        <view v-else-if="learningState === 'error'" class="mt-8rpx fx-between">
          <text class="t-26 text-ink-2">学习进度加载失败</text>
          <button class="min-h-56rpx px-8rpx t-26 text-main" @click="refreshDashboard">
            重试
          </button>
        </view>
        <view v-else class="pt-10rpx">
          <TjSkeleton :rows="2" />
        </view>
      </view>

      <!-- 功能列表 -->
      <view class="card px-24rpx">
        <button
          v-for="(item, index) in resources"
          :key="item.url"
          class="min-h-100rpx w-full flex items-center gap-16rpx text-left t-28"
          :class="{ 'border-t border-border': index > 0 }"
          hover-class="bg-surface-2"
          @click="openAccountPage(item.url)"
        >
          <view class="h-56rpx w-56rpx shrink-0 fx-ct rounded-16rpx bg-main-soft">
            <TjIcon :name="item.icon" :size="18" color="#b94735" />
          </view>
          <text class="flex-1">{{ item.label }}</text>
          <TjIcon name="right" :size="14" color="#a8adb5" />
        </button>

        <!-- #ifdef MP-WEIXIN -->
        <!--
          微信客服：open-type="contact" 使用小程序后台配置的客服，无需前端 corpId。
          上线前需在公众平台「功能 → 客服」绑定客服人员；未开通时微信会提示“客服功能未开启”。
          H5 没有等价能力，不渲染该入口（见 docs/local-storage.md 的边界说明）。
        -->
        <button
          class="min-h-100rpx w-full flex items-center gap-16rpx border-t border-border text-left t-28"
          open-type="contact"
          hover-class="bg-surface-2"
        >
          <view class="h-56rpx w-56rpx shrink-0 fx-ct rounded-16rpx bg-main-soft">
            <TjIcon name="chat" :size="18" color="#b94735" />
          </view>
          <text class="flex-1">联系客服</text>
          <TjIcon name="right" :size="14" color="#a8adb5" />
        </button>
        <!-- #endif -->
      </view>

      <!-- 退出：描边按钮，不用重色块 -->
      <button
        v-if="user.isLoggedIn"
        class="logout-btn w-full t-28"
        :disabled="loggingOut"
        hover-class="bg-surface-2"
        @click="requestLogout"
      >
        {{ loggingOut ? '正在退出…' : '退出登录' }}
      </button>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.profile-card {
  background: linear-gradient(135deg, var(--color-main-soft) 0%, var(--color-surface) 100%);
}

.profile-avatar {
  box-shadow: 0 2rpx 10rpx rgb(185 71 53 / 8%);
}

.logout-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 84rpx;
  border: 1rpx solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-surface);
  color: var(--color-text-2);

  &[disabled] {
    opacity: 0.6;
  }
}
</style>
