<script setup lang="ts">
import type { CourseCard } from '@/api/course'
import { onLoad, onPullDownRefresh, onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { fetchBestCourses, fetchNewCourses } from '@/api/course'
import CourseTile from '@/components/CourseTile.vue'
import TjEmpty from '@/components/TjEmpty.vue'
import TjIcon from '@/components/TjIcon.vue'
import TjSkeleton from '@/components/TjSkeleton.vue'

/** 分享标题只放品牌 + 栏目，不带用户信息（转发卡片会显示给任何人） */
const SHARE_TITLE = '天机学堂 · 精选技术课程'

const shortcuts = [
  { label: '课程分类', desc: '按方向找课', icon: 'technology', fallback: 'settings', url: '/pages/category/index', tab: true },
  { label: '全部课程', desc: '全部好课', icon: 'design', fallback: 'image', url: '/pages/course/list', tab: false },
  { label: '我的课程', desc: '继续学习', icon: 'exam', fallback: 'medal', url: '/pages/learning/index', tab: false },
  { label: '学习助手', desc: 'AI 答疑', icon: 'language', fallback: 'chatbubble', url: '/pages/assistant/index', tab: false },
]

const sections = [
  { key: 'featured', label: '精选好课' },
  { key: 'recent', label: '新课上架' },
] as const

type CourseSection = (typeof sections)[number]['key']

const activeSection = ref<CourseSection>('featured')
const featured = ref<CourseCard[]>([])
const recent = ref<CourseCard[]>([])
const errors = ref({ featured: false, recent: false })
const loading = ref(true)
const currentCourses = computed(() => activeSection.value === 'featured' ? featured.value : recent.value)

// 分类图标加载失败时回退到 TjIcon
const failedIcons = ref<string[]>([])

function markIconFailed(icon: string): void {
  if (!failedIcons.value.includes(icon))
    failedIcons.value.push(icon)
}

function courseBadge(course: CourseCard): string {
  if (course.free === 1)
    return '免费'
  return course.courseType === 1 ? '直播' : ''
}

async function loadCourses(): Promise<void> {
  loading.value = true
  const [best, newest] = await Promise.allSettled([fetchBestCourses(), fetchNewCourses()])
  featured.value = best.status === 'fulfilled' ? best.value : []
  recent.value = newest.status === 'fulfilled' ? newest.value : []
  errors.value = {
    featured: best.status === 'rejected',
    recent: newest.status === 'rejected',
  }
  loading.value = false
}

function openShortcut(item: (typeof shortcuts)[number]): void {
  if (item.tab)
    uni.switchTab({ url: item.url })
  else
    uni.navigateTo({ url: item.url })
}

function openSearch(): void {
  uni.navigateTo({ url: '/pages/search/index' })
}

function openCourseList(): void {
  uni.navigateTo({ url: '/pages/course/list' })
}

onLoad(loadCourses)
onPullDownRefresh(async () => {
  try {
    await loadCourses()
  }
  finally {
    uni.stopPullDownRefresh()
  }
})

// 仅微信小程序生效；H5 没有右上角菜单，分享走浏览器自身能力。
onShareAppMessage(() => ({ title: SHARE_TITLE, path: '/pages/index' }))
onShareTimeline(() => ({ title: SHARE_TITLE }))

definePage({ style: { enablePullDownRefresh: true } })
</script>

<template>
  <view class="page">
    <NavBar title="天机学堂" :show-back="false" />
    <view class="mp-content px-24rpx pb-56rpx pt-14rpx">
      <button
        class="search-bar mb-22rpx h-80rpx w-full flex items-center gap-14rpx rounded-40rpx px-26rpx text-left"
        hover-class="opacity-80"
        aria-label="搜索课程"
        @click="openSearch"
      >
        <TjIcon name="search" :size="16" color="#999999" />
        <text class="flex-1 t-26 text-ink-3">搜索课程</text>
        <view class="search-bar__go">
          <text>搜索</text>
        </view>
      </button>

      <view class="hero-banner relative min-h-254rpx flex items-center overflow-hidden rounded-28rpx">
        <image class="absolute inset-0 h-full w-full" src="/static/home-study-hero.jpg" mode="aspectFill" aria-hidden="true" />
        <view class="relative fx-col items-start gap-16rpx px-28rpx py-24rpx">
          <view class="hero-tag">
            <TjIcon name="star-filled" :size="12" color="#b94735" />
            <text>精选课程</text>
          </view>
          <text class="text-42rpx font-700 text-ink leading-tight">找到想学的课</text>
          <button
            class="min-h-61rpx flex items-center gap-6rpx rounded-32rpx bg-main px-24rpx t-24 t-bold text-white"
            hover-class="opacity-80"
            @click="openCourseList"
          >
            浏览全部课程
            <TjIcon name="arrow-right" :size="14" color="#ffffff" />
          </button>
        </view>
      </view>

      <view class="shortcut-card mt-22rpx grid grid-cols-4 rounded-24rpx px-8rpx py-22rpx">
        <button
          v-for="item in shortcuts"
          :key="item.label"
          class="min-w-0 fx-col items-center gap-8rpx rounded-16rpx px-4rpx py-8rpx"
          hover-class="bg-surface-2"
          @click="openShortcut(item)"
        >
          <view class="shortcut-icon">
            <image
              v-if="!failedIcons.includes(item.icon)"
              class="h-96rpx w-96rpx rounded-full"
              :src="`/static/category-icons/${item.icon}.png`"
              mode="aspectFill"
              @error="markIconFailed(item.icon)"
            />
            <TjIcon v-else :name="item.fallback" :size="24" color="#b94735" />
          </view>
          <text class="t-26 t-bold leading-snug text-ink">{{ item.label }}</text>
          <text class="t-20 leading-snug text-ink-3">{{ item.desc }}</text>
        </button>
      </view>

      <view class="section-card mt-24rpx rounded-28rpx">
        <view class="fx-between">
          <view class="flex items-center gap-10rpx">
            <view class="section-mark" />
            <text class="text-36rpx font-700 text-ink">课程推荐</text>
          </view>
          <button class="more-link" hover-class="opacity-70" @click="openCourseList">
            <text>更多</text>
            <TjIcon name="arrow-right" :size="12" color="#999999" />
          </button>
        </view>

        <view class="mt-18rpx flex gap-12rpx">
          <button
            v-for="item in sections"
            :key="item.key"
            class="flex items-center justify-center h-60rpx rounded-32rpx px-22rpx t-24"
            :class="activeSection === item.key ? 'bg-main-soft text-main t-bold' : 'bg-surface-2 text-ink-2'"
            @click="activeSection = item.key"
          >
            {{ item.label }}
          </button>
        </view>

        <view v-if="loading" class="mt-18rpx grid grid-cols-2 gap-16rpx" aria-label="加载课程">
          <view v-for="item in 2" :key="item" class="surface-tile">
            <view class="skeleton-shimmer h-174rpx" />
            <TjSkeleton :rows="2" :avatar="false" />
          </view>
        </view>
        <view v-else-if="errors[activeSection]" class="state-box mt-18rpx">
          <TjIcon name="info" :size="40" color="#c0c4cc" />
          <text class="t-26 text-ink-2">课程暂时加载失败</text>
          <button class="retry-btn" hover-class="opacity-70" @click="loadCourses">
            <TjIcon name="refresh" :size="12" color="#b94735" />
            <text>重试</text>
          </button>
        </view>
        <view v-else-if="currentCourses.length === 0">
          <TjEmpty icon="list" text="暂无课程推荐" action-text="去逛逛" @action="openCourseList" />
        </view>
        <view v-else class="mt-18rpx grid gap-16rpx" :class="currentCourses.length === 1 ? 'grid-cols-1' : 'grid-cols-2'">
          <view v-for="course in currentCourses" :key="course.id" class="surface-tile relative">
            <CourseTile :course="course" />
            <text v-if="courseBadge(course)" class="course-badge" :class="{ 'course-badge--live': course.free !== 1 }">
              {{ courseBadge(course) }}
            </text>
          </view>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.hero-banner {
  background-color: #f1d9c4;
  aspect-ratio: 2.65;
}

.search-bar {
  background: var(--color-surface-2);
  border: 1rpx solid var(--color-border);
  box-shadow: 0 4rpx 14rpx rgba(25, 35, 43, 0.03);
}

.search-bar__go {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 56rpx;
  padding: 0 22rpx;
  border-radius: 28rpx;
  background: var(--color-main-soft);
  color: var(--color-main);
  font-size: 24rpx;
  font-weight: 600;
}

.hero-tag {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  height: 44rpx;
  padding: 0 16rpx;
  border-radius: 22rpx;
  background: rgba(255, 255, 255, 0.72);
  color: var(--color-main);
  font-size: 22rpx;
  font-weight: 600;
}

.shortcut-card {
  background: var(--color-surface);
  box-shadow: 0 8rpx 24rpx rgba(25, 35, 43, 0.04);
}

.shortcut-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 96rpx;
  height: 96rpx;
  border-radius: 50%;
  background: var(--color-main-soft);
  box-shadow: 0 8rpx 18rpx rgba(185, 71, 53, 0.1);
}

.section-card {
  padding: 24rpx;
  background: var(--color-surface);
  box-shadow: 0 8rpx 24rpx rgba(25, 35, 43, 0.04);
}

.section-mark {
  width: 8rpx;
  height: 30rpx;
  border-radius: 4rpx;
  background: var(--color-main);
}

.more-link {
  display: flex;
  align-items: center;
  gap: 4rpx;
  height: 56rpx;
  padding: 0 14rpx 0 18rpx;
  color: var(--color-text-3);
  font-size: 24rpx;
  background: var(--color-surface-2);
  border-radius: 28rpx;
}

.surface-tile {
  overflow: hidden;
  background: var(--color-surface);
  border-radius: var(--radius);
  box-shadow: 0 10rpx 30rpx rgba(25, 35, 43, 0.06);
}

.state-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14rpx;
  padding: 44rpx 0 36rpx;
  border-radius: var(--radius);
  background: var(--color-surface-2);
}

.retry-btn {
  display: flex;
  align-items: center;
  gap: 6rpx;
  height: 56rpx;
  padding: 0 26rpx;
  border-radius: 28rpx;
  background: var(--color-surface);
  color: var(--color-main);
  font-size: 24rpx;
  font-weight: 600;
}

.course-badge {
  position: absolute;
  top: 12rpx;
  left: 12rpx;
  z-index: 2;
  padding: 4rpx 12rpx;
  border-radius: 18rpx;
  background: rgba(185, 71, 53, 0.92);
  color: #ffffff;
  font-size: 20rpx;
  line-height: 1.4;
  pointer-events: none;
}

.course-badge--live {
  background: rgba(25, 35, 43, 0.72);
}
</style>
