<script setup lang="ts">
import type { CategoryNode, CourseCard } from '@/api/course'
import { onLoad, onPullDownRefresh, onReachBottom, onShareAppMessage, onShareTimeline, onUnload } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { fetchCategoryTree, fetchCoursePage } from '@/api/course'
import CourseTile from '@/components/CourseTile.vue'

definePage({ style: { enablePullDownRefresh: true } })

const SORT_OPTIONS = [
  { value: 'default', label: '综合' },
  { value: 'new', label: '最新' },
  { value: 'hot', label: '最热' },
] as const

type Sort = (typeof SORT_OPTIONS)[number]['value']
const PAGE_SIZE = 12

const categories = ref<CategoryNode[]>([])
const activeCategoryId = ref('')
const activeSort = ref<Sort>('default')
const categoryFailed = ref(false)
const categoryLoading = ref(false)
const courses = ref<CourseCard[]>([])
const pageNo = ref(0)
const total = ref(0)
const hasMore = ref(false)
const loading = ref(true)
const courseFailed = ref(false)

let requestVersion = 0

function findCategoryPath(nodes: CategoryNode[], id: string): CategoryNode[] {
  for (const node of nodes) {
    if (node.id === id)
      return [node]

    const subpath = node.children?.length ? findCategoryPath(node.children, id) : []
    if (subpath.length)
      return [node, ...subpath]
  }
  return []
}

const categoryPath = computed(() => findCategoryPath(categories.value, activeCategoryId.value))
const rootCategory = computed(() => categoryPath.value[0])
const groupCategory = computed(() => categoryPath.value[1])
const groups = computed(() => rootCategory.value?.children ?? [])
const leaves = computed(() => groupCategory.value?.children ?? [])
const filteredTitle = computed(() => {
  const active = categoryPath.value[categoryPath.value.length - 1]
  return active?.name ?? (activeCategoryId.value ? '筛选课程' : '全部课程')
})
const caption = computed(() => categoryPath.value.slice(0, -1).map(item => item.name).join(' / '))

async function loadCategories(): Promise<void> {
  if (categoryLoading.value)
    return
  categoryLoading.value = true
  categoryFailed.value = false
  try {
    categories.value = await fetchCategoryTree()
  }
  catch {
    categoryFailed.value = true
  }
  finally {
    categoryLoading.value = false
  }
}

async function loadCourses(reset = false): Promise<void> {
  if (!reset && (loading.value || !hasMore.value))
    return

  const version = ++requestVersion
  const nextPage = reset ? 1 : pageNo.value + 1
  loading.value = true
  courseFailed.value = false

  if (reset) {
    courses.value = []
    pageNo.value = 0
    total.value = 0
    hasMore.value = false
  }

  try {
    const page = await fetchCoursePage(
      {
        categoryId: activeCategoryId.value || undefined,
        sort: activeSort.value,
        pageNo: nextPage,
        pageSize: PAGE_SIZE,
      },
      { auth: false, toast: false },
    )
    if (version !== requestVersion)
      return

    pageNo.value = page.pageNo
    total.value = page.total
    hasMore.value = page.hasMore
    if (reset) {
      courses.value = page.list
    }
    else {
      const seen = new Set(courses.value.map(course => course.id))
      courses.value.push(...page.list.filter(course => !seen.has(course.id)))
    }
  }
  catch {
    if (version === requestVersion)
      courseFailed.value = true
  }
  finally {
    if (version === requestVersion)
      loading.value = false
  }
}

function selectCategory(id: string): void {
  if (activeCategoryId.value === id)
    return
  activeCategoryId.value = id
  void loadCourses(true)
}

function selectSort(sort: Sort): void {
  if (activeSort.value === sort)
    return
  activeSort.value = sort
  void loadCourses(true)
}

function openSearch(): void {
  uni.navigateTo({ url: '/pages/search/index' })
}

onLoad((options) => {
  activeCategoryId.value = options?.categoryId ?? ''
  void loadCategories()
  void loadCourses(true)
})

onPullDownRefresh(async () => {
  try {
    await Promise.all([loadCategories(), loadCourses(true)])
  }
  finally {
    uni.stopPullDownRefresh()
  }
})

onReachBottom(() => {
  if (!courseFailed.value)
    void loadCourses()
})

onUnload(() => {
  requestVersion++
})

// 仅微信小程序生效；把当前分类带进分享路径，打开后就是同一筛选结果。
onShareAppMessage(() => {
  const categoryId = activeCategoryId.value
  return {
    title: `${filteredTitle.value} · 天机学堂`,
    path: categoryId ? `/pages/course/list?categoryId=${encodeURIComponent(categoryId)}` : '/pages/course/list',
  }
})
onShareTimeline(() => ({
  title: `${filteredTitle.value} · 天机学堂`,
  query: activeCategoryId.value ? `categoryId=${encodeURIComponent(activeCategoryId.value)}` : '',
}))
</script>

<template>
  <view class="page">
    <NavBar title="课程列表" back-fallback="/pages/category/index" />
    <view class="mp-content px-24rpx pb-[calc(40rpx+env(safe-area-inset-bottom))] pt-16rpx">
      <view class="card-pad mb-20rpx">
        <view class="flex items-center justify-between gap-12rpx">
          <view class="min-w-0">
            <text v-if="caption" class="mb-4rpx block text-ink-2 t-24 t-ellipsis">{{ caption }}</text>
            <text class="block break-words text-ink t-36 t-bold">{{ filteredTitle }}</text>
          </view>
          <button
            class="h-66rpx shrink-0 fx-ct gap-8rpx rounded-34rpx bg-surface-2 px-18rpx text-ink-2 t-24"
            @click="openSearch"
          >
            <u-icon name="search" size="28" />
            搜索
          </button>
        </view>

        <scroll-view class="mt-20rpx w-full whitespace-nowrap" scroll-x :scroll-into-view="rootCategory ? `root-${rootCategory.id}` : 'all-categories'">
          <view class="inline-flex gap-12rpx">
            <button
              id="all-categories"
              class="min-h-56rpx shrink-0 rounded-30rpx px-21rpx t-26"
              :class="activeCategoryId ? 'bg-surface-2 text-ink-2' : 'bg-main-soft text-main t-bold'"
              @click="selectCategory('')"
            >
              全部
            </button>
            <button
              v-for="category in categories"
              :id="`root-${category.id}`"
              :key="category.id"
              class="min-h-56rpx shrink-0 rounded-30rpx px-21rpx t-26"
              :class="rootCategory?.id === category.id ? 'bg-main-soft text-main t-bold' : 'bg-surface-2 text-ink-2'"
              @click="selectCategory(category.id)"
            >
              {{ category.name }}
            </button>
          </view>
        </scroll-view>

        <view v-if="groups.length" class="mt-14rpx flex flex-wrap gap-12rpx">
          <button
            v-for="group in groups"
            :key="group.id"
            class="min-h-54rpx rounded-26rpx px-18rpx t-24"
            :class="groupCategory?.id === group.id ? 'bg-main-soft text-main t-bold' : 'bg-surface-2 text-ink-2'"
            @click="selectCategory(group.id)"
          >
            {{ group.name }}
          </button>
        </view>

        <view v-if="leaves.length" class="mt-14rpx flex flex-wrap gap-12rpx">
          <button
            v-for="leaf in leaves"
            :key="leaf.id"
            class="min-h-54rpx rounded-26rpx px-18rpx t-24"
            :class="activeCategoryId === leaf.id ? 'bg-main-soft text-main t-bold' : 'bg-surface-2 text-ink-2'"
            @click="selectCategory(leaf.id)"
          >
            {{ leaf.name }}
          </button>
        </view>

        <button v-if="categoryFailed" class="mt-10rpx min-h-56rpx text-left text-main t-24" @click="loadCategories">
          重新加载分类
        </button>
      </view>

      <view class="mb-18rpx fx-between px-4rpx">
        <view class="flex items-center gap-28rpx">
          <button
            v-for="option in SORT_OPTIONS"
            :key="option.value"
            class="h-56rpx fx-ct t-28"
            :class="option.value === activeSort ? 'text-main t-bold' : 'text-ink-2'"
            @click="selectSort(option.value)"
          >
            {{ option.label }}
          </button>
        </view>
        <text v-if="pageNo" class="shrink-0 text-ink-2 t-24">共 {{ total }} 门</text>
      </view>

      <view v-if="courses.length" class="grid grid-cols-2 gap-18rpx">
        <CourseTile v-for="course in courses" :key="course.id" :course="course" />
      </view>
      <view v-else-if="loading" class="grid grid-cols-2 gap-18rpx" aria-label="正在加载课程">
        <view v-for="item in 4" :key="item" class="card">
          <view class="skeleton-shimmer h-174rpx" />
          <view class="fx-col gap-14rpx p-18rpx">
            <view class="skeleton-shimmer h-22rpx w-4/5 rounded-6rpx" />
            <view class="skeleton-shimmer h-18rpx w-1/2 rounded-6rpx" />
          </view>
        </view>
      </view>
      <view v-else class="card-pad fx-col items-center gap-16rpx py-54rpx text-center">
        <u-icon name="search" size="54" color="#b94735" />
        <text class="text-ink t-28 t-bold">{{ courseFailed ? '课程加载失败' : '当前分类暂无课程' }}</text>
        <button
          v-if="courseFailed || activeCategoryId"
          class="min-h-68rpx rounded-36rpx bg-main-soft px-28rpx text-main t-26 t-bold"
          @click="courseFailed ? loadCourses(true) : selectCategory('')"
        >
          {{ courseFailed ? '重新加载' : '查看全部课程' }}
        </button>
      </view>

      <view v-if="courses.length && (loading || hasMore || courseFailed)" class="mt-20rpx">
        <button
          class="min-h-68rpx w-full rounded-20rpx bg-surface text-main t-26"
          :disabled="loading"
          @click="loadCourses()"
        >
          {{ loading ? '正在加载…' : courseFailed ? '重试加载更多' : '加载更多' }}
        </button>
      </view>
    </view>
  </view>
</template>
