<script setup lang="ts">
import type { CourseCard } from '@/api/course'
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { fetchBestCourses, fetchNewCourses } from '@/api/course'
import CourseTile from '@/components/CourseTile.vue'

const shortcuts = [
  { label: '课程分类', icon: 'technology', url: '/pages/category/index', tab: true },
  { label: '全部课程', icon: 'design', url: '/pages/course/list', tab: false },
  { label: '我的课程', icon: 'exam', url: '/pages/learning/index', tab: false },
  { label: '学习助手', icon: 'language', url: '/pages/assistant/index', tab: false },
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

definePage({ style: { enablePullDownRefresh: true } })
</script>

<template>
  <view class="page">
    <NavBar title="天机学堂" :show-back="false" />
    <view class="mp-content px-24rpx pb-56rpx pt-14rpx">
      <button
        class="mb-22rpx h-78rpx w-full flex items-center gap-14rpx rounded-40rpx bg-white px-24rpx text-left t-26 text-ink-2"
        @click="openSearch"
      >
        <u-icon name="search" size="32" />
        <text>搜索课程</text>
      </button>

      <view class="hero-banner relative min-h-254rpx flex items-center overflow-hidden rounded-28rpx">
        <image class="absolute inset-0 h-full w-full" src="/static/home-study-hero.jpg" mode="aspectFill" aria-hidden="true" />
        <view class="relative fx-col items-start gap-16rpx px-28rpx py-24rpx">
          <text class="text-42rpx font-700 text-ink leading-tight">找到想学的课</text>
          <button
            class="min-h-61rpx rounded-32rpx bg-main px-24rpx t-24 t-bold text-white"
            hover-class="opacity-80"
            @click="openCourseList"
          >
            浏览全部课程
          </button>
        </view>
      </view>

      <view class="mt-22rpx grid grid-cols-4 rounded-24rpx bg-white px-8rpx py-22rpx">
        <button
          v-for="item in shortcuts"
          :key="item.label"
          class="min-w-0 fx-col items-center gap-10rpx rounded-16rpx py-4rpx t-24 leading-snug text-ink"
          hover-class="bg-surface-2"
          @click="openShortcut(item)"
        >
          <image
            class="h-82rpx w-82rpx rounded-22rpx"
            :src="`/static/category-icons/${item.icon}.png`"
            mode="aspectFill"
          />
          <text>{{ item.label }}</text>
        </button>
      </view>

      <view class="mt-34rpx">
        <view class="fx-between mb-12rpx">
          <text class="text-36rpx font-700 text-ink">课程推荐</text>
          <button class="h-56rpx px-8rpx t-24 text-main" @click="openCourseList">
            查看全部
          </button>
        </view>
        <view class="mb-18rpx flex gap-12rpx">
          <button
            v-for="item in sections"
            :key="item.key"
            class="h-60rpx rounded-32rpx px-22rpx t-24"
            :class="activeSection === item.key ? 'bg-main-soft text-main t-bold' : 'bg-white text-ink-2'"
            @click="activeSection = item.key"
          >
            {{ item.label }}
          </button>
        </view>

        <view v-if="loading" class="grid grid-cols-2 gap-16rpx" aria-label="加载课程">
          <view v-for="item in 2" :key="item" class="skeleton-shimmer h-246rpx rounded-20rpx" />
        </view>
        <view v-else-if="errors[activeSection]" class="card-pad fx-between gap-16rpx">
          <text class="t-26 text-ink-2">课程暂时加载失败</text>
          <button class="min-h-56rpx shrink-0 px-10rpx t-26 text-main" @click="loadCourses">
            重试
          </button>
        </view>
        <view v-else-if="currentCourses.length === 0" class="card-pad t-26 text-ink-2">
          暂无课程推荐
        </view>
        <view v-else class="grid gap-16rpx" :class="currentCourses.length === 1 ? 'grid-cols-1' : 'grid-cols-2'">
          <CourseTile v-for="course in currentCourses" :key="course.id" :course="course" />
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
</style>
