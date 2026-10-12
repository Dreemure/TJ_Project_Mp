<script setup lang="ts">
import type {
  ChapterItem,
  ExamInfo,
  LearningTabItem,
  PlayHandlePayload,
  SectionItem,
} from './types/learning'
import type { CourseAndSectionVO } from '@/api/class'

import type { Id } from '@/api/types'
import { onLoad } from '@dcloudio/uni-app'
/**
 * 学习页（移植自 H5 `pages/learning/index.vue`）。
 *
 * 契约：`/pages/learning/index?id=<课程id>&sectionId=<小节id>`（sectionId 选填）。
 *
 * **视频刻意没有移植**：用户端的播放器是腾讯云 TCPlayer（CDN 脚本 + `window` 全局），
 * 小程序里没有 DOM / window，跑不起来。按迁移规范降级为
 * 「播放区占位提示 + 目录 + 问答 + 笔记 + 练习」，视频相关的播放签名、播放进度上报、
 * 播完自动连播一并裁掉（它们都依附于播放器）。
 *
 * 与用户端的其他差异：
 *   1. 用户端是「左侧播放区 + 右侧边栏」，小程序窄屏放不下，改成上下布局 + tab；
 *   2. provide/inject 的 currentPlayData 改成 props 下传（小程序里 props 更直观，也不会出现
 *      子组件拿到旧对象的问题）；
 *   3. 用户端点小节即播放视频，这里点小节 = 选中该小节（决定笔记 / 问答取哪一节），
 *      带练习的小节点「练习」标签、考试小节走考试流程 —— 交互保留，只是没有视频。
 */
import { computed, ref } from 'vue'

import { getLearningClassDetails } from '@/api/class'
import Catalogue from './components/Catalogue.vue'
import Note from './components/Note.vue'
import Practise from './components/Practise.vue'
import Question from './components/Question.vue'

definePage({
  style: {
    navigationBarTitleText: '课程学习',
  },
})

/** 课程 id：路由参数一律是字符串，且 id 可能是不安全的雪花号，所以**不要数值化** */
const courseId = ref<string>('')
/** 路由里指定的小节 id（选填）：决定首屏选中哪一节 */
const routeSectionId = ref<string>('')

/** 课程 + 目录 + 学习进度；后端未启动时保持 null，页面显示空状态 */
const detail = ref<CourseAndSectionVO | null>(null)
const loading = ref(false)
const loadFailed = ref(false)

const chapters = computed<ChapterItem[]>(() => detail.value?.chapters ?? [])

/** 当前选中的小节（决定笔记 / 问答取哪一节，也决定目录高亮） */
const currentSectionId = ref<string>('')
const currentSectionName = ref<string>('')
/** 当前小节所属的章 id：新增笔记与提问的必填项，从目录反查出来 */
const currentChapterId = ref<string>('')

/** 主区域：1 小节内容（视频占位），2 练习 / 考试（与用户端的 pageType 含义一致） */
const pageType = ref<1 | 2>(1)
/** 练习 / 考试入参 */
const examInfo = ref<ExamInfo>()

/** tab：0 目录，1 问答，2 笔记（对应用户端右侧栏的三个入口） */
const tabIndex = ref(0)
const tabs: LearningTabItem[] = [{ name: '目录' }, { name: '问答' }, { name: '笔记' }]

/** 播放区提示文案：视频没移植，明确告诉用户去哪里看 */
const playerTip = computed(() =>
  loading.value
    ? '课程加载中～'
    : '小程序端暂不支持视频播放，请前往网页端学习本小节视频',
)

/** 路由参数取值：query 里的值一定是字符串，缺失时给空串 */
function readQuery(query: Record<string, unknown> | undefined, key: string): string {
  const raw = query?.[key]
  return typeof raw === 'string' ? raw : ''
}

/** 课程 + 目录 + 学习进度（用户端的 loadClassDetail 前半段） */
async function loadDetail(): Promise<void> {
  if (courseId.value === '') {
    loadFailed.value = true
    return
  }
  loading.value = true
  loadFailed.value = false
  try {
    const res = await getLearningClassDetails(courseId.value)
    detail.value = res?.data ?? null
    applyDetail()
  }
  catch {
    // 拦截器已统一 toast；这里保证不白屏
    detail.value = null
    loadFailed.value = true
  }
  finally {
    loading.value = false
  }
}

/** 找到某个小节所属的章（新增笔记 / 提问都要 chapterId） */
function chapterOf(sectionId: Id, list: ChapterItem[]): string {
  return String(
    list.find(chapter => (chapter.sections ?? []).some(item => String(item.id) === String(sectionId)))
      ?.id ?? '',
  )
}

/** 选中小节：更新当前小节与所属章（用户端这部分写在 playHadle 里） */
function chooseSection(section: SectionItem): void {
  currentSectionId.value = String(section.id)
  currentSectionName.value = section.name
  currentChapterId.value = chapterOf(section.id, chapters.value)
}

/**
 * 首屏定位要展示的小节：路由 sectionId > 最近学习 > 第一章第一节
 * （选择顺序与用户端 `applyDetail` 完全一致，只是不再去取播放地址）。
 */
function applyDetail(): void {
  const flat: SectionItem[] = chapters.value.flatMap(chapter => chapter.sections ?? [])
  if (flat.length === 0)
    return
  const wanted = routeSectionId.value || String(detail.value?.latestSectionId ?? '')
  const section = flat.find(item => String(item.id) === wanted) ?? flat[0]
  if (!section)
    return
  chooseSection(section)
}

onLoad((query) => {
  courseId.value = readQuery(query, 'id')
  routeSectionId.value = readQuery(query, 'sectionId')
  void loadDetail()
})

/** 进入练习 / 考试：小节 type 2 是视频（挂着的练习），3 是考试 */
function openPractice(item: SectionItem): void {
  examInfo.value = {
    sectionId: item.id,
    type: item.type === 3 ? 2 : 1,
    courseId: courseId.value,
  }
  pageType.value = 2
}

/** 开始考试前确认（考试只能考一次，与用户端的 ConfirmDialog 文案一致） */
function startExamination(item: SectionItem): void {
  if (item.type === 2) {
    openPractice(item)
    return
  }
  uni.showModal({
    title: '确认考试',
    content:
      '温馨提示：考试只能考一次，如果中途退出或未提交结果，将不会允许再次考试，确认考试请点击 继续考试',
    confirmText: '继续考试',
    cancelText: '等会再来',
    success: (res) => {
      if (res.confirm)
        openPractice(item)
    },
  })
}

/**
 * 目录 / 练习组件发来的事件。
 * tp：1 视频小节（选中），2 练习，3 考试，9 从练习返回，0 本章学完。
 */
function playHadle(payload: PlayHandlePayload): void {
  const type = Number(payload.tp)
  const item = payload.item

  if (type === 0) {
    // 用户端由「视频播完」触发；小程序端没有播放器，保留文案兜底
    uni.showToast({ title: '本章学习完毕，做做练习吧', icon: 'none' })
    return
  }
  if (!item)
    return
  if (type === 9) {
    pageType.value = 1
    return
  }

  chooseSection(item)
  if (type === 2 || type === 3) {
    startExamination(item)
    return
  }
  // 视频小节：选中它（笔记 / 问答跟着切），播放区显示占位提示
  pageType.value = 1
}

/** 目录展开某章：记下 chapterId（与用户端的 openCatalogue 作用一致） */
function openCatalogue(chapterId: Id): void {
  currentChapterId.value = String(chapterId)
}

/** tab 切换（u-tabs 的 change 回参是下标） */
function changeTab(index: number): void {
  tabIndex.value = index
}

/** 从练习返回小节内容 */
function backToSection(): void {
  pageType.value = 1
}

/** 去课程详情（用户端点封面会跳详情） */
function goCourseDetail(): void {
  const id = detail.value?.id
  if (!id)
    return
  uni.navigateTo({ url: `/pages/classDetails/index?id=${encodeURIComponent(String(id))}` })
}
</script>

<template>
  <view class="page-wrap">
    <!-- 课程信息（用户端在右侧栏顶部，小程序里放到页面最上方） -->
    <view class="page-card fx-al-ct">
      <image
        v-if="detail?.coverUrl"
        class="mr-10px h-56px w-100px shrink-0 rounded-4px"
        :src="detail.coverUrl"
        mode="aspectFill"
        @click="goCourseDetail"
      />
      <view class="fx-1 min-w-0">
        <view class="ft-16 ft-wt-600 text-ellipsis-1">
          {{ detail?.name || '课程学习' }}
        </view>
        <view class="mt-4px ft-12 ft-cl-des">
          讲师 : {{ detail?.teacherName || '—' }}
        </view>
      </view>
    </view>

    <!-- 播放区：视频未移植（腾讯云 TCPlayer 依赖 window），改成明确的占位提示 -->
    <view v-if="pageType === 1" class="page-card">
      <view class="video-holder fx-cl-ct">
        <u-empty mode="list" :text="playerTip" margin-top="0" />
        <view v-if="currentSectionName" class="mt-8px ft-12 ft-cl-des">
          当前小节：{{ currentSectionName }}
        </view>
        <view class="mt-4px ft-12 ft-cl-des">
          目录、问答、笔记与练习都可以在小程序里正常使用
        </view>
      </view>
    </view>

    <!-- 练习 / 考试：替换播放区（与用户端 pageType 切换一致） -->
    <Practise
      v-else
      :key="String(examInfo?.sectionId ?? '')"
      :exam-info="examInfo"
      @back="backToSection"
    />

    <!-- 目录 / 问答 / 笔记 -->
    <view class="page-card">
      <u-tabs
        :list="tabs"
        :current="tabIndex"
        :gutter="24"
        bg-color="transparent"
        @change="changeTab"
      />

      <view v-if="tabIndex === 0" class="mt-10px">
        <view v-if="loading" class="fx-ct py-30px">
          <u-loading mode="circle" color="var(--color-main)" />
        </view>
        <u-empty
          v-else-if="chapters.length === 0"
          mode="list"
          :text="loadFailed ? '课程目录加载失败，请检查后端服务' : '暂无课程目录～'"
          margin-top="30"
        />
        <Catalogue
          v-else
          :data="chapters"
          :play-id="currentSectionId"
          @play-hadle="playHadle"
          @open-catalogue="openCatalogue"
        />
      </view>

      <Question
        v-else-if="tabIndex === 1"
        :course-id="courseId"
        :chapter-id="currentChapterId"
        :section-id="currentSectionId"
        :course-name="detail?.name ?? ''"
      />

      <Note
        v-else
        :course-id="courseId"
        :chapter-id="currentChapterId"
        :section-id="currentSectionId"
        :current-time="0"
      />
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* 播放区占位：高度跟用户端的视频区域接近，避免目录被顶到看不见的地方 */
.video-holder {
  height: 200px;
}
</style>
