<script setup lang="ts">
import type {
  AnswerValue,
  ExamInfo,
  PracticeQuestion,
} from '../types/learning'

import type { ExamAnswerDetail, SubmitExamResult } from '@/api/subject'
/**
 * 学习页练习 / 考试（移植自 H5 `pages/learning/components/Practise.vue`）。
 *
 * 接口契约（与用户端一致，不能改）：
 *   - 取题 `POST /exam/v2/exams`（`getSubject`）：**不返回正确答案与解析**，只给题干 / 题型 / 选项 / 分值；
 *   - 交卷 `POST /exam/v2/exams/details`（`postSubject`）：返回本次得分与是否通过。
 * 作答口径：单选 / 多选 / 不定项绑 **1 起始的选项序号**（多选提交时按逗号拼接，
 * 后端 `normalizeChoiceAnswer` 是拆逗号后排序比对的，拼成 "12" 会被当成一个序号而永远判错）。
 *
 * 与用户端的差异（都是平台适配）：
 *   1. PrimeVue 的 RadioButton / Checkbox / Textarea → uview-pro 的
 *      `u-radio-group` / `u-checkbox-group` / `u-textarea`；题干与选项用 `rich-text` 渲染 HTML 片段；
 *   2. 用户端交卷后只弹一句「答案提交成功, 请前往个人中心查看」并回到视频，
 *      小程序端没有「我的考试」页、也没有视频可回，所以把接口返回的**得分与是否通过**直接展示出来，
 *      并提供「返回目录」按钮（否则这次练习的结果用户根本看不到）；
 *   3. 用户端挂在 `onBeforeUnmount` 上的「离开前提醒交卷」不再保留：
 *      小程序页面卸载时弹确认框已经没有意义（页面已经销毁，提交也拿不到后续交互）。
 */
import { computed, onMounted, ref, watch } from 'vue'

import { getSubject, postSubject } from '@/api/subject'

const props = defineProps<{
  /** 练习 / 考试入参：{ sectionId, type, courseId }，type 1 练习 2 考试 */
  examInfo?: ExamInfo
}>()

const emit = defineEmits<{ (e: 'back'): void }>()

/** 当前题目的作答态（叠加在接口返回的题目上，接口不返回答案） */
const questions = ref<PracticeQuestion[]>([])
/** 试卷 id（= 取题接口返回的 examId，交卷时原样回传；没配题时后端不返回） */
const examId = ref<string>('')
const loading = ref(false)
const loadFailed = ref(false)
const submitting = ref(false)
/** 交卷结果（接口返回的得分与是否通过） */
const result = ref<SubmitExamResult | null>(null)

/** 是否已交卷 */
const submitted = computed(() => result.value !== null)

/**
 * 取题（`POST /exam/v2/exams`）。
 * 后端未启动时接口会失败：清空题目并标记失败，页面显示空状态而不是白屏。
 */
async function loadSubject(): Promise<void> {
  if (!props.examInfo)
    return
  loading.value = true
  loadFailed.value = false
  try {
    const res = await getSubject({
      // 入参契约是 { sectionId, type, courseId }：sectionId 是小节（或测试节点）id
      sectionId: props.examInfo.sectionId,
      type: props.examInfo.type,
      courseId: props.examInfo.courseId,
    })
    const data = res?.data
    // 重新取题时清掉上一次的作答与结果
    questions.value = (data?.questions ?? []).map(item => ({ ...item }))
    examId.value = data?.examId === undefined || data?.examId === null ? '' : String(data.examId)
    result.value = null
  }
  catch {
    // 拦截器已统一 toast，这里保证不白屏
    questions.value = []
    examId.value = ''
    loadFailed.value = true
  }
  finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadSubject()
})

// 小节变化时重新取题（页面用 :key 重建组件的场景之外，再兜一层）
watch(
  () => String(props.examInfo?.sectionId ?? ''),
  () => {
    void loadSubject()
  },
)

/**
 * 是否可以交卷。
 *
 * 小节没配题时后端**不返回** `examId`（空题目 + 空 examId），这时提交必然失败，
 * 所以按钮置灰、一个请求都不发（与用户端一致）。
 */
const canSubmit = computed<boolean>(() => examId.value !== '' && examId.value !== '0')

/** 是否已作答：数组看长度，字符串看非空（判断题绑的是 'true' / 'false'，永远算已作答） */
function isAnswered(item: PracticeQuestion): boolean {
  const value = item.answers
  if (Array.isArray(value))
    return value.length > 0
  if (typeof value === 'string')
    return value.trim() !== ''
  return value !== undefined && value !== null
}

/** 未作答题数 */
const unansweredCount = computed(
  () => questions.value.filter(item => !isAnswered(item)).length,
)

/**
 * 把作答值归一化成接口要求的字符串。
 * 多选必须用**逗号**拼接并按序号排序（后端拆逗号后排序比对）。
 */
function toAnswerText(value: AnswerValue | undefined): string {
  if (Array.isArray(value)) {
    return [...value]
      .map(item => String(item))
      .sort((a, b) => Number(a) - Number(b))
      .join(',')
  }
  if (value === undefined || value === null)
    return ''
  return String(value)
}

/** 题型文案（与用户端逐字一致） */
function subjectTypeWt(type: number): string {
  switch (type) {
    case 1:
      return ' (选择题) '
    case 2:
      return ' (多选题) '
    case 3:
      return ' (不定项选择题) '
    case 4:
      return ' (判断题) '
    case 5:
      return ' (主观题) '
    default:
      return ''
  }
}

/** 交卷：没有题目直接不发请求，有未作答的先确认（用户端的 ConfirmDialog → uni.showModal） */
function submit(): void {
  if (!canSubmit.value || submitting.value)
    return

  if (unansweredCount.value > 0) {
    uni.showModal({
      title: '确认交卷',
      content: '还有未提交答案，是否要提交答卷。',
      confirmText: '确认提交',
      cancelText: '我再看看',
      success: (res) => {
        if (res.confirm)
          void postSubjectHandle()
      },
    })
    return
  }
  void postSubjectHandle()
}

/** 提交试卷：交卷入参是后端契约的 `{ id, examDetails }` */
async function postSubjectHandle(): Promise<void> {
  if (!canSubmit.value)
    return
  submitting.value = true
  const examDetails: ExamAnswerDetail[] = questions.value.map(item => ({
    questionId: item.id,
    answer: toAnswerText(item.answers),
    questionType: item.type,
  }))
  try {
    const res = await postSubject({ id: examId.value, examDetails })
    if (res?.code === 200) {
      // 得分由接口返回，前端只展示、不计算（练习提交后后端才会判分）
      result.value = res.data ?? null
      uni.showToast({ title: '答案提交成功', icon: 'none' })
      // 已交卷的试卷不能再交一次（考试只能考一次）
      examId.value = ''
    }
  }
  catch {
    // 拦截器已统一 toast
  }
  finally {
    submitting.value = false
  }
}

/** 返回目录（小程序端没有视频可返回） */
function goBack(): void {
  emit('back')
}

/** 主观题作答回填：u-textarea 的 update:modelValue（只接受字符串） */
function updateSubjective(item: PracticeQuestion, value: string): void {
  item.answers = typeof value === 'string' ? value : String(value ?? '')
}

/** 重新取一套题（练习可以重做；考试后端只允许考一次，失败时会由拦截器提示） */
function retry(): void {
  void loadSubject()
}
</script>

<template>
  <view class="page-card">
    <view class="fx-sb fx-al-ct">
      <text class="ft-16 ft-wt-600">{{ examInfo?.type === 2 ? '考试' : '练习' }}</text>
      <text class="ft-14 text-main" @click="goBack">返回目录</text>
    </view>

    <!-- 交卷结果：得分与是否通过都来自接口返回 -->
    <view v-if="submitted && result" class="result-box mt-10px">
      <view class="ft-16 ft-wt-600">
        本次得分：<text class="text-main">{{ result.score }}</text> 分
      </view>
      <view class="ft-14 mt-4px" :class="result.passed ? 'text-success' : 'text-danger'">
        {{ result.passed ? '恭喜，本次考核通过' : '很遗憾，本次考核未通过' }}
      </view>
      <view class="fx-al-ct mt-10px">
        <u-button type="primary" size="small" @click="goBack">
          返回目录
        </u-button>
        <u-button
          v-if="examInfo?.type === 1"
          class="ml-10px"
          type="info"
          size="small"
          plain
          @click="retry"
        >
          再练一次
        </u-button>
      </view>
    </view>

    <template v-else>
      <!-- 答题卡 -->
      <view class="mt-10px">
        <view class="fx-al-ct ft-14">
          <text class="ft-cl-2">答题卡</text>
          <text class="ml-10px ft-12 ft-cl-des">
            已答 {{ questions.length - unansweredCount }} / {{ questions.length }}
          </text>
        </view>

        <view class="fx-al-ct fx-wp mt-10px">
          <text
            v-for="(item, index) in questions"
            :key="item.id"
            class="card-no"
            :class="isAnswered(item) ? 'card-no--done' : ''"
          >
            {{ index + 1 }}
          </text>
        </view>
      </view>

      <view v-if="loading" class="fx-ct py-30px">
        <u-loading mode="circle" color="var(--color-main)" />
      </view>

      <u-empty
        v-else-if="questions.length === 0"
        mode="list"
        :text="loadFailed ? '题目加载失败，请检查后端服务' : '本小节暂无题目～'"
        margin-top="30"
      />

      <template v-else>
        <view v-for="(item, index) in questions" :key="item.id" class="question-item">
          <view class="ft-14 leading-24px">
            <text>{{ index + 1 }}.{{ subjectTypeWt(item.type) }}</text>
            <!-- 题干来自题库，可能带 HTML 片段（用户端用 v-html，小程序端等价物是 rich-text） -->
            <rich-text class="question-name" :nodes="item.name" />
          </view>

          <!-- 1 单选题：选项值用 1 起始的序号（后端判分口径），标签显示后端给的 key -->
          <u-radio-group v-if="item.type === 1" v-model="item.answers" class="mt-8px">
            <u-radio v-for="(it, ind) in item.options" :key="it.key" :name="ind + 1">
              <view class="fx-al-ct">
                <text class="shrink-0">{{ it.key }}.</text>
                <!-- 选项正文可能带 HTML 片段（用户端用 v-html） -->
                <rich-text class="option-content" :nodes="it.content" />
              </view>
            </u-radio>
          </u-radio-group>

          <!-- 2 多选题 / 3 不定项选择题 -->
          <u-checkbox-group
            v-else-if="item.type === 2 || item.type === 3"
            v-model="item.answers"
            class="mt-8px"
          >
            <u-checkbox v-for="(it, ind) in item.options" :key="it.key" :name="ind + 1">
              <view class="fx-al-ct">
                <text class="shrink-0">{{ it.key }}.</text>
                <rich-text class="option-content" :nodes="it.content" />
              </view>
            </u-checkbox>
          </u-checkbox-group>

          <!-- 4 判断题：值用 'true' / 'false'（与用户端 String(false) 发出去的值一致） -->
          <u-radio-group v-else-if="item.type === 4" v-model="item.answers" class="mt-8px">
            <u-radio name="true" label="A. 正确" />
            <u-radio name="false" label="B. 错误" />
          </u-radio-group>

          <!-- 5 主观题 -->
          <view v-else-if="item.type === 5" class="mt-8px">
            <u-textarea
              :model-value="typeof item.answers === 'string' ? item.answers : ''"
              :maxlength="200"
              height="180"
              border="surround"
              placeholder="请输入你的答案"
              @update:model-value="updateSubjective(item, $event)"
            />
          </view>
        </view>

        <view class="fx-ct mt-16px">
          <u-button
            type="primary"
            :loading="submitting"
            :disabled="!canSubmit"
            @click="submit"
          >
            提交试卷
          </u-button>
        </view>
        <view v-if="!canSubmit && !loading" class="fx-ct mt-6px ft-12 ft-cl-des">
          本小节暂无题目
        </view>
      </template>
    </template>
  </view>
</template>

<style lang="scss" scoped>
.card-no {
  display: inline-block;
  width: 22px;
  margin: 0 10px 10px 0;
  line-height: 22px;
  color: var(--color-font3);
  text-align: center;
  border: 1px solid var(--color-font3);
  border-radius: 2px;
}

.card-no--done {
  color: var(--color-white);
  background-color: var(--color-success);
  border-color: var(--color-success);
}

.question-item {
  padding: 10px 0;
  border-bottom: 1px solid var(--color-background2);
}

/* 题干与选项正文都是 HTML 片段，rich-text 默认是 inline，这里让它跟随文字排版 */
.question-name,
.option-content {
  display: inline;
  font-size: 14px;
  line-height: 24px;
}

.result-box {
  padding: 12px;
  background-color: var(--color-background5);
  border-radius: 8px;
}
</style>
