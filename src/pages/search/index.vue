<script setup lang="ts">
import type { CourseCard } from '@/api/course'
import { onReachBottom, onUnload } from '@dcloudio/uni-app'
import { ref } from 'vue'
import { fetchCoursePage, fetchTrending } from '@/api/course'
import CourseTile from '@/components/CourseTile.vue'
import TjLoading from '@/components/TjLoading.vue'
import { getStorage, setStorage } from '@/utils/storage'

const HISTORY_KEY = 'searchHistory'
const HISTORY_LIMIT = 10
const PAGE_SIZE = 12

const keyword = ref('')
const submitted = ref('')
const history = ref(readHistory())
const trending = ref<string[]>([])
const trendingLoading = ref(false)
const trendingFailed = ref(false)
const results = ref<CourseCard[]>([])
const loading = ref(false)
const failed = ref(false)
const pageNo = ref(0)
const total = ref(0)
const hasMore = ref(false)

// 输入清空或提交新词后，之前的请求不能再更新结果。
let requestVersion = 0

function readHistory(): string[] {
  const value = getStorage<unknown>(HISTORY_KEY)
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, HISTORY_LIMIT) : []
}

function saveHistory(words: string[]): void {
  history.value = words
  // 存储不可用时仍保留当前页面的搜索记录（setStorage 内部已兜底，不抛异常）。
  setStorage(HISTORY_KEY, words)
}

async function loadTrending(): Promise<void> {
  trendingLoading.value = true
  trendingFailed.value = false
  try {
    trending.value = await fetchTrending()
  }
  catch {
    trendingFailed.value = true
  }
  finally {
    trendingLoading.value = false
  }
}

async function loadResults(reset = false): Promise<void> {
  if (!submitted.value || (!reset && (loading.value || !hasMore.value)))
    return

  const version = ++requestVersion
  const nextPage = reset ? 1 : pageNo.value + 1
  loading.value = true
  failed.value = false
  try {
    const page = await fetchCoursePage(
      { keyword: submitted.value, pageNo: nextPage, pageSize: PAGE_SIZE },
      { auth: false, toast: false },
    )
    if (version !== requestVersion)
      return

    pageNo.value = page.pageNo
    total.value = page.total
    hasMore.value = page.hasMore
    if (reset) {
      results.value = page.list
    }
    else {
      const seen = new Set(results.value.map(course => course.id))
      results.value.push(...page.list.filter(course => !seen.has(course.id)))
    }
  }
  catch {
    if (version === requestVersion)
      failed.value = true
  }
  finally {
    if (version === requestVersion)
      loading.value = false
  }
}

function resetResults(): void {
  requestVersion++
  pageNo.value = 0
  total.value = 0
  hasMore.value = false
  loading.value = false
  failed.value = false
  results.value = []
}

function submit(word = keyword.value): void {
  const value = word.trim()
  if (!value || value.length > 32) {
    uni.showToast({ title: value ? '关键词最多 32 个字符' : '请输入课程关键词', icon: 'none' })
    return
  }
  if (loading.value && submitted.value === value)
    return

  keyword.value = value
  submitted.value = value
  saveHistory([value, ...history.value.filter(item => item !== value)].slice(0, HISTORY_LIMIT))
  resetResults()
  void loadResults(true)
}

function clearInput(): void {
  keyword.value = ''
  submitted.value = ''
  resetResults()
}

function clearHistory(): void {
  uni.showModal({
    title: '清空搜索历史',
    content: '删除本机保存的搜索记录？',
    confirmColor: '#b94735',
    success(result) {
      if (result.confirm)
        saveHistory([])
    },
  })
}

function loadMore(): void {
  void loadResults(failed.value && pageNo.value === 0)
}

onReachBottom(() => {
  if (!failed.value)
    loadMore()
})
onUnload(() => {
  requestVersion++
})
void loadTrending()
</script>

<template>
  <view class="page">
    <NavBar title="课程搜索" />
    <view class="mp-content px-24rpx pb-[calc(40rpx+env(safe-area-inset-bottom))] pt-16rpx">
      <view class="card mb-20rpx flex items-center gap-12rpx p-14rpx">
        <view class="min-w-0 flex flex-1 items-center gap-12rpx rounded-32rpx bg-surface-2 px-20rpx">
          <u-icon name="search" size="34" color="#666666" />
          <input
            v-model="keyword"
            class="h-74rpx min-w-0 flex-1 text-ink t-28"
            type="text"
            :maxlength="32"
            placeholder="搜索课程名称"
            placeholder-style="color: #777777"
            confirm-type="search"
            aria-label="搜索课程名称"
            @confirm="submit()"
          >
          <button
            v-if="keyword || submitted"
            class="h-52rpx w-48rpx shrink-0 fx-ct text-ink-2 t-26"
            aria-label="清空搜索内容"
            @click="clearInput"
          >
            <u-icon name="close" size="24" />
          </button>
        </view>
        <button class="h-74rpx shrink-0 fx-ct rounded-32rpx bg-main px-30rpx text-white t-28 t-bold" @click="submit()">
          搜索
        </button>
      </view>

      <template v-if="!submitted">
        <view v-if="history.length" class="card-pad mb-20rpx">
          <view class="mb-18rpx fx-between">
            <text class="text-ink t-30 t-bold">搜索历史</text>
            <button class="h-56rpx fx-ct px-8rpx text-ink-2 t-24" @click="clearHistory">
              清空
            </button>
          </view>
          <view class="flex flex-wrap gap-12rpx">
            <button
              v-for="word in history"
              :key="word"
              class="min-h-56rpx max-w-full rounded-30rpx bg-surface-2 px-22rpx text-ink-2 t-26 t-ellipsis"
              hover-class="opacity-75"
              @click="submit(word)"
            >
              {{ word }}
            </button>
          </view>
        </view>

        <view class="card-pad">
          <text class="mb-20rpx block text-ink t-30 t-bold">热门搜索</text>
          <TjLoading v-if="trendingLoading" variant="inline" text="正在加载热门词…" />
          <button v-else-if="trendingFailed" class="min-h-56rpx text-main t-26" @click="loadTrending">
            重新加载热门词
          </button>
          <text v-else-if="!trending.length" class="text-ink-2 t-26">暂无热门词</text>
          <view v-else class="flex flex-wrap gap-12rpx">
            <button
              v-for="word in trending"
              :key="word"
              class="min-h-56rpx max-w-full rounded-30rpx bg-main-soft px-22rpx text-main t-26 t-ellipsis"
              hover-class="opacity-75"
              @click="submit(word)"
            >
              {{ word }}
            </button>
          </view>
        </view>
      </template>

      <template v-else>
        <view v-if="results.length" class="mb-16rpx flex items-center justify-between gap-16rpx px-4rpx">
          <text class="min-w-0 text-ink t-30 t-bold t-ellipsis">“{{ submitted }}”的搜索结果</text>
          <text class="shrink-0 text-ink-2 t-24">共 {{ total }} 门</text>
        </view>
        <view v-if="results.length" class="grid grid-cols-2 gap-18rpx">
          <CourseTile v-for="course in results" :key="course.id" :course="course" />
        </view>
        <view v-else-if="loading" class="card-pad">
          <TjLoading variant="page" text="正在搜索课程…" :subtext="`关键词：${submitted}`" />
        </view>
        <view v-else class="card-pad fx-col items-center py-58rpx text-center">
          <u-icon name="search" size="54" color="#b94735" />
          <text class="mt-14rpx break-words text-ink t-28 t-bold">
            {{ failed ? '搜索失败，请重试' : `没有找到“${submitted}”相关课程` }}
          </text>
          <button
            class="mt-24rpx min-h-68rpx rounded-36rpx bg-main-soft px-28rpx text-main t-26 t-bold"
            @click="failed ? loadMore() : clearInput()"
          >
            {{ failed ? '重新搜索' : '返回热门搜索' }}
          </button>
        </view>

        <view v-if="results.length && (loading || hasMore || failed)" class="mt-20rpx text-center">
          <button
            class="min-h-68rpx w-full rounded-20rpx bg-surface text-main t-26"
            :disabled="loading"
            @click="loadMore"
          >
            {{ loading ? '正在加载…' : failed ? '重试加载更多' : '加载更多' }}
          </button>
        </view>
      </template>
    </view>
  </view>
</template>
