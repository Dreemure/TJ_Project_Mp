<script setup lang="ts">
import type { CatalogueNode, CourseDetail } from '@/api/course'
import type { SectionProgress } from '@/api/learning'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { fetchCourseDetail, formatDuration } from '@/api/course'
import { fetchCourseProgress, fetchPlaybackUrl, saveSectionProgress } from '@/api/learning'
import TjLoading from '@/components/TjLoading.vue'
import { readPreviewCourses } from '@/preview/account'
import { isLocalH5Preview } from '@/preview/mode'
import { useUserStore } from '@/stores/user'

const VIDEO_TYPE = 2
const REPORT_INTERVAL = 15_000
const VIDEO_ID = 'study-video'
const userStore = useUserStore()

const courseId = ref('')
const course = ref<CourseDetail>()
const current = ref<CatalogueNode>()
const progress = ref<Record<string, SectionProgress>>({})
const progressPercent = ref<number>()
const courseLoading = ref(true)
const courseError = ref('')
const playerLoading = ref(false)
const playerError = ref('')
const progressLoadFailed = ref(false)
const progressSaveFailed = ref(false)
const mediaUrl = ref('')
const initialTime = ref(0)

let requestedSectionId = ''
let loadedAsLoggedIn: boolean | undefined
let playbackRequest = 0
let currentTime = 0
let duration = 0
let lastReportAt = 0
let playbackStarted = false
let progressQueue = Promise.resolve()
const lastReports = new Map<string, SectionProgress>()

const groups = computed(() => {
  const catalogues = course.value?.catalogues ?? []
  const chapters = catalogues.filter(item => item.children?.length)
  const looseSections = catalogues.filter(item => item.type !== 1 && !item.children?.length)
  return [
    ...chapters.map(chapter => ({ id: chapter.id, name: chapter.name, sections: chapter.children })),
    ...(looseSections.length ? [{ id: 'sections', name: '课程小节', sections: looseSections }] : []),
  ]
})
const sections = computed(() => groups.value.flatMap(group => group.sections))
const nextVideo = computed(() => {
  const index = sections.value.findIndex(section => section.id === current.value?.id)
  return sections.value.slice(index + 1).find(section => section.type === VIDEO_TYPE)
})
const hasCourse = computed(() => {
  if (isLocalH5Preview)
    return readPreviewCourses().some(item => item.courseId === courseId.value)
  return Boolean(course.value?.purchased && userStore.isLoggedIn)
})
const locked = computed(() => Boolean(current.value && !current.value.trailer && !hasCourse.value))

onLoad((options) => {
  courseId.value = options?.courseId ?? ''
  requestedSectionId = options?.sectionId ?? ''
})

onShow(() => {
  if (loadedAsLoggedIn !== userStore.isLoggedIn)
    void loadCourse()
})

onHide(() => {
  if (mediaUrl.value)
    uni.createVideoContext(VIDEO_ID).pause()
  flushProgress()
})

onUnload(() => {
  flushProgress()
  playbackRequest++
})

async function loadCourse(): Promise<void> {
  flushProgress()
  playbackStarted = false
  playbackRequest++
  mediaUrl.value = ''
  if (loadedAsLoggedIn !== userStore.isLoggedIn)
    lastReports.clear()
  loadedAsLoggedIn = userStore.isLoggedIn
  courseLoading.value = true
  courseError.value = ''
  progressLoadFailed.value = false
  const wanted = current.value?.id || requestedSectionId
  if (!courseId.value) {
    courseError.value = '缺少课程编号'
    courseLoading.value = false
    return
  }
  try {
    course.value = await fetchCourseDetail(courseId.value)
    const saved = hasCourse.value && !isLocalH5Preview
      ? await fetchCourseProgress(courseId.value).catch(() => {
          progressLoadFailed.value = true
          return undefined
        })
      : undefined
    progress.value = Object.fromEntries((saved?.sections ?? []).map(item => [item.sectionId, item]))
    progressPercent.value = saved?.progressPercent
    const preferred = wanted || saved?.latestSectionId
    const section = sections.value.find(item => item.id === preferred)
      ?? sections.value.find(item => item.type === VIDEO_TYPE)
      ?? sections.value[0]
    if (section)
      void selectSection(section)
  }
  catch (error) {
    courseError.value = error instanceof Error ? error.message : '课程目录加载失败'
  }
  finally {
    courseLoading.value = false
  }
}

async function selectSection(section: CatalogueNode): Promise<void> {
  flushProgress()
  const request = ++playbackRequest
  current.value = section
  mediaUrl.value = ''
  playerError.value = ''
  playerLoading.value = false
  playbackStarted = false
  const previous = progress.value[section.id]
  initialTime.value = previous && !previous.finished ? previous.moment : 0
  currentTime = initialTime.value
  duration = section.mediaDuration
  lastReportAt = Date.now()

  if (section.type !== VIDEO_TYPE || isLocalH5Preview || !userStore.isLoggedIn || locked.value)
    return

  playerLoading.value = true
  try {
    const playback = await fetchPlaybackUrl(courseId.value, section.id)
    if (request === playbackRequest)
      mediaUrl.value = playback.mediaUrl
  }
  catch (error) {
    if (request === playbackRequest)
      playerError.value = error instanceof Error ? error.message : '播放地址获取失败'
  }
  finally {
    if (request === playbackRequest)
      playerLoading.value = false
  }
}

function reloadVideo(): void {
  if (current.value)
    void selectSection(current.value)
}

function goCourseDetail(): void {
  uni.redirectTo({ url: `/pages/course/detail?id=${encodeURIComponent(courseId.value)}` })
}

function goLogin(): void {
  uni.navigateTo({ url: '/pages/login/index' })
}

function startPlayback(): void {
  playbackStarted = true
  flushProgress()
}

function updatePlayback(event: { detail: { currentTime: number, duration?: number } }): void {
  if (!Number.isFinite(event.detail.currentTime))
    return
  currentTime = Math.max(0, Math.min(86_400, Math.floor(event.detail.currentTime)))
  if (event.detail.duration && Number.isFinite(event.detail.duration))
    duration = event.detail.duration
  if (Date.now() - lastReportAt >= REPORT_INTERVAL)
    flushProgress()
}

function flushProgress(finished = false): void {
  const section = current.value
  if (!section || !mediaUrl.value || !playbackStarted || !hasCourse.value || isLocalH5Preview)
    return
  const report = { sectionId: section.id, moment: currentTime, finished }
  const last = lastReports.get(section.id)
  if (last?.moment === report.moment && (last.finished || !finished))
    return

  lastReportAt = Date.now()
  lastReports.set(section.id, report)
  const accountId = userStore.userInfo?.id
  progressQueue = progressQueue.then(async () => {
    if (!userStore.isLoggedIn || accountId !== userStore.userInfo?.id)
      return
    try {
      const result = await saveSectionProgress(courseId.value, report)
      progress.value[section.id] = { ...report, finished: result.finished }
      progressPercent.value = result.progressPercent
      progressSaveFailed.value = false
    }
    catch {
      if (lastReports.get(section.id) === report)
        lastReports.delete(section.id)
      progressSaveFailed.value = true
    }
  })
}

function pausePlayback(): void {
  flushProgress()
}

function finishPlayback(): void {
  currentTime = Math.min(86_400, Math.floor(Math.max(duration, currentTime)))
  flushProgress(true)
  playbackStarted = false
}

function onPlaybackError(): void {
  flushProgress()
  mediaUrl.value = ''
  playerError.value = '视频加载失败，请重新获取播放地址'
}

function sectionStatus(section: CatalogueNode): string {
  if (section.type !== VIDEO_TYPE)
    return '练习'
  if (progress.value[section.id]?.finished)
    return '已学完'
  if (section.trailer && !hasCourse.value)
    return '可试看'
  return section.mediaDuration > 0 ? formatDuration(section.mediaDuration) : '视频'
}
</script>

<template>
  <view class="page">
    <NavBar title="课程学习" back-fallback="/pages/learning/index" />

    <view v-if="courseLoading" class="mx-24rpx my-28rpx rounded-20rpx bg-surface">
      <TjLoading variant="page" text="正在加载课程目录…" subtext="准备学习进度与章节列表" />
    </view>
    <view v-else-if="courseError" class="mx-24rpx my-28rpx rounded-20rpx bg-surface p-40rpx text-center">
      <text class="block text-ink-2">{{ courseError }}</text>
      <button v-if="courseId" class="mx-auto mt-24rpx btn-main w-200rpx" @click="loadCourse">
        重新加载
      </button>
    </view>

    <template v-else-if="course">
      <view v-if="mediaUrl" class="bg-black">
        <video
          :id="VIDEO_ID"
          :key="current?.id"
          class="h-410rpx w-full"
          :src="mediaUrl"
          :poster="course.coverUrl"
          :initial-time="initialTime"
          :show-center-play-btn="true"
          controls
          @play="startPlayback"
          @pause="pausePlayback"
          @ended="finishPlayback"
          @timeupdate="updatePlayback"
          @error="onPlaybackError"
        />
      </view>
      <view v-else class="min-h-360rpx fx-ct flex-col gap-20rpx bg-[#192936] px-40rpx py-48rpx text-center text-white">
        <TjLoading v-if="playerLoading" variant="inline" theme="dark" text="正在获取播放地址…" />
        <template v-else>
          <u-icon :name="locked && !isLocalH5Preview ? 'lock' : 'play-circle'" color="#ced9df" size="38" />
          <text v-if="!current">这门课程暂时没有目录</text>
          <text v-else-if="current.type !== VIDEO_TYPE">请在网页端学习中心完成此练习</text>
          <text v-else-if="isLocalH5Preview">本地预览可查看课程目录，视频请在微信小程序登录后播放</text>
          <template v-else-if="locked">
            <text>报名后即可学习此小节</text>
            <button class="btn-accent min-w-220rpx px-28rpx" @click="goCourseDetail">
              查看报名
            </button>
          </template>
          <template v-else-if="!userStore.isLoggedIn">
            <text>登录后即可试看</text>
            <button class="btn-main min-w-220rpx px-28rpx" @click="goLogin">
              前往登录
            </button>
          </template>
          <template v-else-if="playerError">
            <text>{{ playerError }}</text>
            <button class="btn-main min-w-220rpx px-28rpx" @click="reloadVideo">
              重试播放
            </button>
          </template>
        </template>
      </view>

      <view class="bg-surface px-28rpx py-24rpx">
        <text class="block text-24rpx text-ink-2">{{ course.name }}</text>
        <text class="mt-4rpx block text-36rpx font-bold text-ink">{{ current?.name || '课程学习' }}</text>
        <view v-if="progressPercent !== undefined || nextVideo" class="mt-20rpx fx-between gap-16rpx">
          <text v-if="progressPercent !== undefined" class="text-24rpx text-ink-2">已学 {{ progressPercent }}%</text>
          <button
            v-if="nextVideo"
            class="ml-auto rounded-32rpx bg-surface-2 px-22rpx py-8rpx text-24rpx text-ink"
            @click="selectSection(nextVideo)"
          >
            下一节
          </button>
        </view>
        <view v-if="progressLoadFailed" class="mt-16rpx fx-between gap-16rpx text-24rpx text-ink-2">
          <text>学习记录暂未加载</text>
          <button class="text-24rpx text-main" @click="loadCourse">
            重试
          </button>
        </view>
        <text v-if="progressSaveFailed" class="mt-16rpx block text-24rpx text-ink-2">
          学习进度暂未同步，播放时会继续尝试
        </text>
      </view>

      <view class="px-24rpx pb-48rpx pt-28rpx">
        <view class="mb-20rpx fx-between">
          <text class="text-32rpx font-bold text-ink">课程目录</text>
          <text class="text-24rpx text-ink-2">{{ sections.length }} 节</text>
        </view>
        <view
          v-for="(group, groupIndex) in groups"
          :key="group.id"
          class="mb-20rpx overflow-hidden rounded-20rpx bg-surface"
        >
          <view class="bg-surface-2 px-22rpx py-16rpx text-26rpx font-semibold text-ink">
            第 {{ groupIndex + 1 }} 章 · {{ group.name }}
          </view>
          <button
            v-for="(section, index) in group.sections"
            :key="section.id"
            class="w-full fx-between gap-14rpx border-t-1rpx border-border border-t-solid px-22rpx py-22rpx text-left"
            :class="section.id === current?.id ? 'bg-surface-2 text-main' : 'text-ink'"
            hover-class="opacity-75"
            @click="selectSection(section)"
          >
            <text class="w-42rpx flex-none text-24rpx">{{ index + 1 }}</text>
            <text class="min-w-0 flex-1 text-28rpx leading-snug">{{ section.name }}</text>
            <text class="flex-none text-22rpx text-ink-2">{{ sectionStatus(section) }}</text>
          </button>
        </view>
      </view>
    </template>
  </view>
</template>
