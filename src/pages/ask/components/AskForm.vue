<script setup lang="ts">
import type { AskForm, SelectOption } from './types'

import type { CourseCatalog } from '@/api/classDetails'
import type { Id } from '@/api/types'
/**
 * 发布 / 编辑问题表单（移植自 H5 `pages/ask/index.vue` 的表单部分）。
 *
 * 与用户端的差异（都是平台适配，字段与校验口径完全一致）：
 *   1. PrimeVue 的 InputText / Textarea / Select → uview-pro 的
 *      `u-input` / `u-textarea` / `u-select`（移动端用底部弹层选择章节，比级联弹层好点）；
 *   2. 用户端的 el-cascader（章 → 小节）在窄屏上很难操作，保留了它「先选章、再选小节」的语义，
 *      但换成两个下拉：切换章时会清掉已选小节，避免出现「章 A + 属于章 B 的小节」；
 *   3. 用户端提交成功会跳 `/result/success`（小程序端没有这个页面），改成返回上一页并刷新列表。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { getClassCourses, getQuestionsDetails, postQuestions, putQuestions } from '@/api/classDetails'

import { sameId } from '@/api/types'

const props = withDefaults(
  defineProps<{
    /** 课程 id（提问必须挂在某门课程下） */
    courseId?: Id
    /** 课程名称，仅展示 */
    courseTitle?: string
    /** 是否编辑模式（type=edit） */
    isEdit?: boolean
    /** 编辑模式下要修改的问题 id */
    queryId?: Id
  }>(),
  {
    courseId: '',
    courseTitle: '',
    isEdit: false,
    queryId: '',
  },
)

const emit = defineEmits<{ (e: 'submitted'): void }>()

const form = reactive<AskForm>({
  courseId: '',
  chapterId: undefined,
  sectionId: undefined,
  title: '',
  anonymity: false,
  description: '',
})

/** 章 / 小节的可选项（接口失败时保持空数组，页面照常可用） */
const chapterList = ref<CourseCatalog[]>([])
const optionsLoading = ref(false)

const chapterOptions = computed<SelectOption[]>(() =>
  chapterList.value.map(item => ({ value: item.id, label: item.name })),
)

/** 当前章下的小节选项 */
const sectionOptions = computed<SelectOption[]>(
  () =>
    chapterList.value
      .find(item => sameId(item.id, form.chapterId))
      ?.sections
      ?.map(section => ({ value: section.id, label: section.name })) ?? [],
)

/** 选择器当前显示的文案 */
const chapterLabel = computed(
  () => chapterOptions.value.find(item => sameId(item.value, form.chapterId))?.label ?? '',
)
const sectionLabel = computed(
  () => sectionOptions.value.find(item => sameId(item.value, form.sectionId))?.label ?? '',
)

/** u-select 的显示开关（v-model 控制弹出 / 收起） */
const showChapterPicker = ref(false)
const showSectionPicker = ref(false)

/**
 * 与用户端一致的提交条件：课程、章、小节、标题、描述都不为空。
 * 课程名只做展示，不参与校验（query 里没带 title 时也能提交）。
 */
const isSend = computed(
  () =>
    String(props.courseId) !== ''
    && form.chapterId !== undefined
    && form.sectionId !== undefined
    && form.title.trim() !== ''
    && form.description.trim() !== '',
)

/** 课程目录（章 → 小节），供两个下拉使用 */
async function loadChapters(): Promise<void> {
  if (String(props.courseId) === '')
    return
  optionsLoading.value = true
  try {
    const res = await getClassCourses(props.courseId)
    chapterList.value = res?.data ?? []
  }
  catch {
    // 拦截器已统一 toast，页面保持「请选择章节」的可选状态
    chapterList.value = []
  }
  finally {
    optionsLoading.value = false
  }
}

/**
 * 编辑模式回显。
 *
 * 后端 `QuestionVO` 不返回 courseId / chapterId / sectionId，所以只能回显标题、描述与匿名标记，
 * 章节需要用户重新选择（用户端的注释里也写明了这一点）。
 */
async function loadQuestionDetail(): Promise<void> {
  if (String(props.queryId) === '')
    return
  try {
    const detail = (await getQuestionsDetails(props.queryId))?.data
    if (!detail)
      return
    form.title = detail.title ?? ''
    form.description = detail.description ?? ''
    form.anonymity = Boolean(detail.anonymity)
  }
  catch {
    // 拦截器已统一 toast；回显失败时保留表单原值
  }
}

onMounted(() => {
  form.courseId = props.courseId
  void loadChapters()
  if (props.isEdit)
    void loadQuestionDetail()
})

// 课程变化（理论上进页面就定了）时同步表单里的 courseId
watch(
  () => props.courseId,
  (id) => {
    form.courseId = id
  },
)

/** 选择章：清掉已选小节，避免「章 A + 小节属于章 B」的组合 */
function onChapterConfirm(items: SelectOption[]): void {
  form.chapterId = items?.[0]?.value
  form.sectionId = undefined
}

/** 选择小节 */
function onSectionConfirm(items: SelectOption[]): void {
  form.sectionId = items?.[0]?.value
}

/** 打开小节下拉前先确认选过章（用户端是 disabled） */
function openSectionPicker(): void {
  if (form.chapterId === undefined) {
    uni.showToast({ title: '请先选择章', icon: 'none' })
    return
  }
  showSectionPicker.value = true
}

/** 提交：新增走 postQuestions，编辑走 putQuestions（动作类请求，成功后返回上一页） */
async function submitForm(): Promise<void> {
  const { chapterId, sectionId } = form
  // isSend 已保证章 / 小节都选过，这里显式收窄掉 undefined（id 原样传，不数值化）
  if (!isSend.value || chapterId === undefined || sectionId === undefined) {
    uni.showToast({ title: '请填写完整的课程、章节与问题信息', icon: 'none' })
    return
  }

  const payload = {
    courseId: props.courseId,
    chapterId,
    sectionId,
    title: form.title,
    description: form.description,
    anonymity: form.anonymity,
  }

  try {
    const res = props.isEdit
      ? await putQuestions({ ...payload, id: props.queryId })
      : await postQuestions(payload)

    if (res?.code === 200) {
      uni.showToast({ title: props.isEdit ? '问题修改成功' : '问题发布成功', icon: 'none' })
      emit('submitted')
      // 小程序端没有用户端的 /result/success 成功页：能返回就返回，不能就回首页
      const pages = getCurrentPages()
      if (pages.length > 1) {
        setTimeout(() => uni.navigateBack(), 800)
      }
      else {
        setTimeout(() => uni.switchTab({ url: '/pages/index/index' }), 800)
      }
    }
  }
  catch {
    // 拦截器已统一 toast
  }
}
</script>

<template>
  <view class="page-card">
    <view class="pb-10px divider-b ft-18 ft-wt-600">
      {{ isEdit ? '编辑问题' : '发布问题' }}
    </view>

    <!-- 提问课程：只展示，不可改 -->
    <view class="fx-al-ct mt-12px">
      <text class="label">提问课程:</text>
      <text class="fx-1 min-w-0 ft-14 text-ellipsis-1">{{ courseTitle || '—' }}</text>
    </view>

    <!-- 提问章节：章 + 小节（用户端是 el-cascader） -->
    <view class="mt-12px">
      <view class="fx-al-ct">
        <text class="label">提问章节:</text>
        <view class="fx-1 min-w-0">
          <view class="fx-al-ct">
            <view class="picker-cell fx-1 min-w-0" @click="showChapterPicker = true">
              <text class="ft-14 text-ellipsis-1" :class="chapterLabel ? '' : 'ft-cl-des'">
                {{ chapterLabel || (optionsLoading ? '章节加载中…' : '请选择章') }}
              </text>
              <u-icon name="arrow-down" :size="24" color="var(--color-font3)" />
            </view>
            <view class="picker-cell fx-1 min-w-0 ml-10px" @click="openSectionPicker">
              <text class="ft-14 text-ellipsis-1" :class="sectionLabel ? '' : 'ft-cl-des'">
                {{ sectionLabel || '请选择小节' }}
              </text>
              <u-icon name="arrow-down" :size="24" color="var(--color-font3)" />
            </view>
          </view>
          <view class="mt-6px ft-12 ft-cl-des leading-20px">
            选择课程，提问将归属于全局课程；选择分类（如1.1）时，笔记归属于分项于分类。
          </view>
        </view>
      </view>
    </view>

    <!-- 问题标题 -->
    <view class="fx-al-ct mt-12px">
      <text class="label">问题标题:</text>
      <view class="fx-1 min-w-0">
        <u-input v-model="form.title" :maxlength="64" border="surround" placeholder="请输入" />
        <text class="ft-12 ft-cl-des">{{ form.title.length }}/64</text>
      </view>
    </view>

    <!-- 问题描述 -->
    <view class="mt-12px">
      <view class="fx-al-ct">
        <text class="label">问题描述:</text>
        <view class="fx-1 min-w-0">
          <u-textarea
            v-model="form.description"
            :maxlength="500"
            height="300"
            count
            border="surround"
            placeholder="请输入"
          />
        </view>
      </view>
    </view>

    <view class="fx-sb fx-al-ct mt-16px">
      <u-checkbox v-model="form.anonymity">
        <text class="ft-14">匿名提问</text>
      </u-checkbox>
      <u-button type="primary" :disabled="!isSend" @click="submitForm">
        发布
      </u-button>
    </view>

    <!-- 章 / 小节选择弹层 -->
    <u-select
      v-model="showChapterPicker"
      :list="chapterOptions"
      title="选择章"
      @confirm="onChapterConfirm"
    />
    <u-select
      v-model="showSectionPicker"
      :list="sectionOptions"
      title="选择小节"
      @confirm="onSectionConfirm"
    />
  </view>
</template>

<style lang="scss" scoped>
/* 表单左侧标签：用户端是 80px 固定宽右对齐，窄屏统一左对齐 */
.label {
  width: 80px;
  flex-shrink: 0;
  font-size: 14px;
  line-height: 24px;
}

.picker-cell {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--color-background4);
  border-radius: 4px;
}
</style>
