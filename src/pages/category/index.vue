<script setup lang="ts">
import type { CategoryNode, CourseCard } from '@/api/course'
import { onLoad, onPullDownRefresh } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { fetchCategoryTree, fetchCoursePage } from '@/api/course'
import CourseTile from '@/components/CourseTile.vue'

definePage({ style: { enablePullDownRefresh: true } })

const roots = ref<CategoryNode[]>([])
const rootId = ref('')
const filterId = ref('')
const courses = ref<CourseCard[]>([])
const total = ref(0)
const categoryError = ref(false)
const courseError = ref(false)
const categoriesLoading = ref(true)
const coursesLoading = ref(false)
let requestId = 0

const activeRoot = computed(() => roots.value.find(item => item.id === rootId.value))
const groups = computed(() => activeRoot.value?.children ?? [])
const title = computed(() => activeRoot.value?.name ?? '全部课程')
const activeGroup = computed(() => groups.value.find(item =>
  item.id === filterId.value || item.children?.some(child => child.id === filterId.value),
))
const leaves = computed(() => activeGroup.value?.children ?? [])

async function loadCourses(): Promise<void> {
  const current = ++requestId
  coursesLoading.value = true
  courseError.value = false
  try {
    const page = await fetchCoursePage({
      categoryId: filterId.value || undefined,
      pageSize: 6,
    })
    if (current === requestId) {
      courses.value = page.list
      total.value = page.total
    }
  }
  catch {
    if (current === requestId) {
      courses.value = []
      total.value = 0
      courseError.value = true
    }
  }
  finally {
    if (current === requestId)
      coursesLoading.value = false
  }
}

async function loadCategories(): Promise<void> {
  categoriesLoading.value = true
  categoryError.value = false
  try {
    const tree = await fetchCategoryTree()
    roots.value = tree.filter(item => item.level === 1)
    if (rootId.value && !roots.value.some(item => item.id === rootId.value)) {
      rootId.value = ''
      filterId.value = ''
    }
  }
  catch {
    categoryError.value = true
  }
  finally {
    categoriesLoading.value = false
  }
}

function selectRoot(id: string): void {
  rootId.value = id
  selectFilter(id)
}

function selectFilter(id: string): void {
  if (filterId.value === id)
    return
  filterId.value = id
  courses.value = []
  total.value = 0
  void loadCourses()
}

function openCourseList(): void {
  const filter = filterId.value
  uni.navigateTo({ url: filter ? `/pages/course/list?categoryId=${encodeURIComponent(filter)}` : '/pages/course/list' })
}

function openSearch(): void {
  uni.navigateTo({ url: '/pages/search/index' })
}

onLoad(() => {
  void loadCategories()
  void loadCourses()
})

onPullDownRefresh(async () => {
  try {
    await loadCategories()
    await loadCourses()
  }
  finally {
    uni.stopPullDownRefresh()
  }
})
</script>

<template>
  <view class="page">
    <NavBar title="课程分类" :show-back="false" />
    <view class="mp-content px-24rpx pb-48rpx pt-16rpx">
      <button
        class="mb-24rpx h-76rpx w-full flex items-center gap-16rpx rounded-40rpx bg-white px-24rpx text-left t-26 text-ink-2"
        @click="openSearch"
      >
        <u-icon name="search" size="32" />
        <text>搜索课程</text>
      </button>

      <view class="grid grid-cols-[168rpx_minmax(0,1fr)] gap-18rpx">
        <view class="sticky top-[calc(var(--navbar-height)+env(safe-area-inset-top)+8px)] self-start overflow-hidden rounded-20rpx bg-white">
          <button
            class="min-h-84rpx w-full border-0 border-l-6rpx border-solid px-10rpx py-18rpx leading-tight t-26"
            :class="rootId === '' ? 'border-main bg-main-soft text-main t-bold' : 'border-transparent text-ink-2'"
            @click="selectRoot('')"
          >
            全部课程
          </button>
          <button
            v-for="item in roots"
            :key="item.id"
            class="min-h-84rpx w-full border-0 border-l-6rpx border-solid px-10rpx py-18rpx leading-tight t-26"
            :class="item.id === rootId ? 'border-main bg-main-soft text-main t-bold' : 'border-transparent text-ink-2'"
            @click="selectRoot(item.id)"
          >
            {{ item.name }}
          </button>
          <text v-if="categoriesLoading" class="block px-10rpx py-20rpx text-center t-22 text-ink-2">加载中</text>
          <button v-else-if="categoryError" class="min-h-72rpx w-full t-24 text-main" @click="loadCategories">
            重试分类
          </button>
        </view>

        <view class="min-w-0">
          <view class="card-pad mb-20rpx">
            <view class="fx-between gap-8rpx">
              <text class="min-w-0 break-words t-32 t-bold">{{ title }}</text>
              <button
                v-if="filterId !== rootId"
                class="min-h-56rpx shrink-0 px-8rpx t-24 text-main"
                @click="selectFilter(rootId)"
              >
                清除筛选
              </button>
            </view>
            <scroll-view v-if="groups.length" :key="rootId" scroll-x class="mt-15rpx w-full whitespace-nowrap">
              <view class="inline-flex items-center gap-10rpx">
                <button
                  v-for="group in groups"
                  :key="group.id"
                  class="min-h-60rpx shrink-0 rounded-18rpx px-16rpx t-24"
                  :class="activeGroup?.id === group.id ? 'bg-main-soft text-main t-bold' : 'bg-surface-2 text-ink-2'"
                  @click="selectFilter(group.id)"
                >
                  {{ group.name }}
                </button>
              </view>
            </scroll-view>
            <view v-if="leaves.length" class="mt-14rpx flex flex-wrap gap-10rpx border-t border-border pt-14rpx">
              <button
                v-for="leaf in leaves"
                :key="leaf.id"
                class="min-h-56rpx rounded-16rpx px-14rpx leading-tight t-24"
                :class="filterId === leaf.id ? 'bg-main-soft text-main t-bold' : 'bg-surface-2 text-ink-2'"
                @click="selectFilter(leaf.id)"
              >
                {{ leaf.name }}
              </button>
            </view>
          </view>

          <view class="fx-between mb-14rpx gap-8rpx">
            <text class="t-28 t-bold">课程列表</text>
            <text v-if="!coursesLoading && !courseError" class="t-24 text-ink-2">{{ total }} 门</text>
          </view>
          <view v-if="coursesLoading" class="card-pad t-26 text-ink-2">
            正在加载课程…
          </view>
          <view v-else-if="courseError" class="card-pad fx-col gap-16rpx">
            <text class="t-26 text-ink-2">课程加载失败，请重试。</text>
            <button class="min-h-56rpx self-start px-10rpx t-26 text-main" @click="loadCourses">
              重新加载
            </button>
          </view>
          <view v-else-if="courses.length === 0" class="card-pad t-26 text-ink-2">
            这个分类暂时没有课程。
          </view>
          <template v-else>
            <view class="grid grid-cols-1 gap-14rpx min-[420px]:grid-cols-2">
              <CourseTile v-for="course in courses" :key="course.id" :course="course" />
            </view>
            <button v-if="total > courses.length" class="mt-16rpx min-h-72rpx w-full t-24 text-main" @click="openCourseList">
              查看全部 {{ total }} 门课
            </button>
          </template>
        </view>
      </view>
    </view>
  </view>
</template>
