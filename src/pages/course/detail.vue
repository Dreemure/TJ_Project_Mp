<script setup lang="ts">
import type { CatalogueNode, CourseDetail } from '@/api/course'
import { onLoad, onShareAppMessage, onShareTimeline, onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { fetchCourseDetail, formatDuration, formatPrice } from '@/api/course'
import { isFavorite, setFavorite } from '@/api/favorites'
import { openCheckout } from '@/api/order'
import CourseCover from '@/components/CourseCover.vue'
import SkeletonCourseDetail from '@/components/SkeletonCourseDetail.vue'
import { readPreviewCourses } from '@/preview/account'
import { isLocalH5Preview } from '@/preview/mode'
import { useCartStore } from '@/stores/cart'
import { useUserStore } from '@/stores/user'
import { ApiError } from '@/utils/request'

const SHARE_FALLBACK_TITLE = '天机学堂 · 精选技术课程'

const user = useUserStore()
const cart = useCartStore()
const id = ref('')
const course = ref<CourseDetail>()
const loading = ref(false)
const failed = ref('')
const activeTab = ref<'intro' | 'catalogue'>('intro')
const openChapters = ref<string[]>([])
const favorite = ref(false)
const favoriteBusy = ref(false)
const adding = ref(false)

const enrolled = computed(() => Boolean(course.value?.purchased)
  || (isLocalH5Preview && readPreviewCourses().some(item => item.courseId === id.value)))
const inCart = computed(() => cart.contains(id.value))
const categories = computed(() => {
  const taxonomy = course.value?.categories
  return [taxonomy?.first, taxonomy?.second, taxonomy?.third].filter(Boolean).join(' / ')
})
const intro = computed(() => plainText(course.value?.introduction))
const audience = computed(() => plainText(course.value?.audience))
const enrollmentText = computed(() => {
  if (enrolled.value)
    return '继续学习'
  return course.value?.price === 0 ? '免费报名' : '立即报名'
})

function plainText(value?: string): string {
  return (value ?? '')
    .replace(/<\/?(?:p|div|br)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .trim()
}

async function load(): Promise<void> {
  if (loading.value)
    return
  if (!id.value) {
    failed.value = '缺少课程编号'
    return
  }
  loading.value = true
  failed.value = ''
  try {
    const detail = await fetchCourseDetail(id.value)
    if (!course.value) {
      const firstChapter = (detail.catalogues ?? []).find(item => item.children?.length)
      if (firstChapter)
        openChapters.value = [firstChapter.id]
    }
    course.value = detail
    if (user.canViewAccount && detail.price > 0 && !enrolled.value)
      void cart.refresh()
    void refreshFavorite()
  }
  catch (error) {
    course.value = undefined
    failed.value = error instanceof ApiError && error.code === 404
      ? '课程不存在或已下架'
      : '暂时无法加载课程'
  }
  finally {
    loading.value = false
  }
}

async function refreshFavorite(): Promise<void> {
  if (!user.canViewAccount || favoriteBusy.value) {
    if (!user.canViewAccount)
      favorite.value = false
    return
  }
  favoriteBusy.value = true
  try {
    favorite.value = await isFavorite(id.value)
  }
  catch {
    favorite.value = false
  }
  finally {
    favoriteBusy.value = false
  }
}

function requireAccount(): boolean {
  if (user.canViewAccount)
    return true
  uni.navigateTo({ url: '/pages/login/index' })
  return false
}

async function toggleFavorite(): Promise<void> {
  if (!course.value || favoriteBusy.value || !requireAccount())
    return
  favoriteBusy.value = true
  try {
    await setFavorite(course.value, !favorite.value)
    favorite.value = !favorite.value
    uni.showToast({ title: favorite.value ? '已收藏' : '已取消收藏', icon: 'none' })
  }
  catch {
    // 请求层统一提示接口错误。
  }
  finally {
    favoriteBusy.value = false
  }
}

function toggleChapter(chapterId: string): void {
  openChapters.value = openChapters.value.includes(chapterId)
    ? openChapters.value.filter(value => value !== chapterId)
    : [...openChapters.value, chapterId]
}

function openStudy(section?: CatalogueNode): void {
  if (section && !enrolled.value && !section.trailer) {
    uni.showToast({ title: '报名后可学习这一节', icon: 'none' })
    return
  }
  if (!requireAccount())
    return
  const sectionQuery = section ? `&sectionId=${encodeURIComponent(section.id)}` : ''
  uni.navigateTo({ url: `/pages/learning/study?courseId=${encodeURIComponent(id.value)}${sectionQuery}` })
}

function enroll(): void {
  if (!course.value || !requireAccount())
    return
  if (enrolled.value)
    openStudy()
  else
    openCheckout([course.value.id])
}

async function addToCart(): Promise<void> {
  if (!course.value || adding.value || !requireAccount())
    return
  if (inCart.value) {
    uni.switchTab({ url: '/pages/cart/index' })
    return
  }
  adding.value = true
  try {
    await cart.add(course.value)
    uni.showToast({ title: '已加入购物车', icon: 'success' })
  }
  catch {
    // 购物车 API 提供错误提示。
  }
  finally {
    adding.value = false
  }
}

onLoad((options) => {
  id.value = options?.id ?? ''
})
onShow(load)

// 仅微信小程序生效；分享标题用课程名，未加载完时回落到品牌标题。
onShareAppMessage(() => {
  const current = course.value
  return current
    ? { title: `${current.name} · 天机学堂`, path: `/pages/course/detail?id=${encodeURIComponent(current.id)}` }
    : { title: SHARE_FALLBACK_TITLE, path: '/pages/index' }
})
onShareTimeline(() => {
  const current = course.value
  return current
    ? { title: `${current.name} · 天机学堂`, query: `id=${encodeURIComponent(current.id)}` }
    : { title: SHARE_FALLBACK_TITLE }
})
</script>

<template>
  <view class="page">
    <NavBar title="课程详情" back-fallback="/pages/category/index" />
    <view class="mp-content">
      <SkeletonCourseDetail v-if="loading && !course" />

      <view v-else-if="course" class="fx-col gap-18rpx p-24rpx pb-168rpx">
        <view class="h-290rpx overflow-hidden rounded-24rpx">
          <CourseCover :src="course.coverUrl" :course-id="course.id" />
        </view>

        <view class="card-pad fx-col gap-16rpx">
          <text v-if="categories" class="t-23 text-ink-2">{{ categories }}</text>
          <view class="flex items-center gap-12rpx">
            <text class="min-w-0 flex-1 break-words text-40rpx font-700 leading-tight">{{ course.name }}</text>
            <button
              class="h-72rpx w-84rpx shrink-0 fx-col items-center justify-center gap-4rpx rounded-16rpx bg-surface-2 text-19rpx"
              :class="favorite ? 'text-main' : 'text-ink-2'"
              :disabled="favoriteBusy"
              @click="toggleFavorite"
            >
              <u-icon :name="favorite ? 'star-fill' : 'star'" size="31" :color="favorite ? '#b94735' : '#555557'" />
              <text>{{ favorite ? '已收藏' : '收藏' }}</text>
            </button>
          </view>
          <view class="fx-between gap-12rpx">
            <text class="text-36rpx font-700 text-danger">{{ formatPrice(course.price) }}</text>
            <view class="flex flex-wrap justify-end gap-10rpx">
              <text class="rounded-12rpx bg-surface-2 px-12rpx py-7rpx t-22 text-ink-2">共 {{ course.sectionNum }} 节</text>
              <text v-if="course.validMonths" class="rounded-12rpx bg-surface-2 px-12rpx py-7rpx t-22 text-ink-2">
                有效期 {{ course.validMonths }} 个月
              </text>
              <text v-if="enrolled" class="rounded-12rpx bg-main-soft px-12rpx py-7rpx t-22 text-main">已报名</text>
            </view>
          </view>
        </view>

        <view class="card">
          <view class="grid grid-cols-2 border-b border-border px-24rpx">
            <button
              class="min-h-85rpx t-28"
              :class="activeTab === 'intro' ? 'text-main t-bold border-b-4rpx border-main' : 'text-ink-2'"
              @click="activeTab = 'intro'"
            >
              课程介绍
            </button>
            <button
              class="min-h-85rpx t-28"
              :class="activeTab === 'catalogue' ? 'text-main t-bold border-b-4rpx border-main' : 'text-ink-2'"
              @click="activeTab = 'catalogue'"
            >
              课程目录
            </button>
          </view>

          <view v-if="activeTab === 'intro'" class="fx-col gap-24rpx px-24rpx py-24rpx">
            <view v-if="intro" class="fx-col gap-10rpx">
              <text class="t-30 t-bold">课程简介</text>
              <text class="whitespace-pre-line t-26 text-ink-2">{{ intro }}</text>
            </view>
            <view v-if="audience" class="fx-col gap-10rpx">
              <text class="t-30 t-bold">适学人群</text>
              <text class="whitespace-pre-line t-26 text-ink-2">{{ audience }}</text>
            </view>
            <view v-if="course.teachers?.length" class="fx-col gap-16rpx">
              <text class="t-30 t-bold">授课老师</text>
              <view v-for="teacher in course.teachers" :key="teacher.id" class="rounded-18rpx bg-surface-2 p-18rpx">
                <text class="block t-28 t-bold">{{ teacher.name }}</text>
                <text v-if="teacher.intro" class="mt-7rpx block t-25 text-ink-2">{{ plainText(teacher.intro) }}</text>
              </view>
            </view>
            <view v-if="!intro && !audience && !course.teachers?.length" class="flex items-center justify-between gap-12rpx">
              <text class="t-26 text-ink-2">这门课暂时没有简介</text>
              <button class="min-h-52rpx px-10rpx t-25 text-main" @click="activeTab = 'catalogue'">
                查看课表
              </button>
            </view>
          </view>

          <view v-else class="fx-col gap-12rpx px-20rpx py-20rpx">
            <text v-if="!course.catalogues?.length" class="px-5rpx py-12rpx t-26 text-ink-2">暂无课时目录</text>
            <template v-for="chapter in course.catalogues" :key="chapter.id">
              <view v-if="chapter.type === 1" class="overflow-hidden rounded-16rpx bg-surface-2">
                <button class="min-h-76rpx w-full fx-between gap-8rpx px-16rpx text-left t-26 t-bold" @click="toggleChapter(chapter.id)">
                  <text class="min-w-0 flex-1 break-words">{{ chapter.name }}</text>
                  <u-icon :name="openChapters.includes(chapter.id) ? 'arrow-up' : 'arrow-down'" size="25" />
                </button>
                <view v-if="openChapters.includes(chapter.id)" class="px-12rpx pb-8rpx">
                  <button
                    v-for="section in chapter.children"
                    :key="section.id"
                    class="min-h-74rpx w-full flex items-center gap-12rpx border-t border-border px-7rpx text-left t-24"
                    :disabled="section.type !== 2"
                    @click="openStudy(section)"
                  >
                    <u-icon :name="section.type === 2 ? 'play-circle' : 'file-text'" size="30" />
                    <text class="min-w-0 flex-1 break-words">{{ section.name }}</text>
                    <text v-if="section.trailer" class="shrink-0 text-main">试看</text>
                    <text v-if="section.mediaDuration > 0" class="shrink-0 text-ink-2">{{ formatDuration(section.mediaDuration) }}</text>
                  </button>
                </view>
              </view>
              <button
                v-else-if="chapter.type === 2"
                class="min-h-76rpx w-full fx-between gap-8rpx rounded-16rpx bg-surface-2 px-16rpx text-left t-26"
                @click="openStudy(chapter)"
              >
                <text>{{ chapter.name }}</text>
                <u-icon name="play-circle" size="30" />
              </button>
            </template>
          </view>
        </view>

        <view class="detail-actions fixed inset-x-0 bottom-0 z-20 border-t border-border bg-white">
          <view class="mp-content flex items-center gap-14rpx px-24rpx py-14rpx">
            <button
              v-if="!enrolled && course.price > 0"
              class="h-78rpx flex-1 rounded-40rpx bg-main-soft text-26rpx t-bold text-main"
              :disabled="adding"
              @click="addToCart"
            >
              {{ adding ? '正在添加…' : inCart ? '查看购物车' : '加入购物车' }}
            </button>
            <button class="btn-main flex-1" @click="enroll">
              {{ enrollmentText }}
            </button>
          </view>
        </view>
      </view>

      <view v-else-if="failed" class="card-pad mx-24rpx mt-22rpx fx-col items-center gap-18rpx py-48rpx">
        <text class="t-30 t-bold">{{ failed }}</text>
        <button v-if="id" class="btn-main px-26rpx" @click="load">
          重新加载
        </button>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.detail-actions {
  padding-bottom: env(safe-area-inset-bottom);
}
</style>
