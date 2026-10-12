<script setup lang="ts">
import type { Question } from '@/api/classDetails'

import type { Id } from '@/api/types'
/**
 * 学习页问答模块（移植自 H5 `pages/learning/components/Question.vue`）。
 *
 * 暗色侧栏里的「当前小节问答列表 + 快速提问」，小程序里放在「问答」tab 下。
 *
 * 与用户端的差异：
 *   1. PrimeVue 的 InputText / Textarea / Checkbox → uview-pro 的 `u-input` / `u-textarea` / `u-checkbox`；
 *   2. 列表改成 z-paging（`pageNo` / `pageSize` + `PageDTO` 契约）；
 *   3. 用户端头像失败时用 `:onerror` 改 item.userIcon，小程序端改成 `|| 默认头像`（不写回数据）；
 *   4. 用户端的 provide/inject 播放态改成 props 下传；
 *   5. 没有选中小节时不传 `sectionId`（用户端传 0 是「查不到」的哨兵值），
 *      这样至少能把整门课的提问列出来，而不是一片空白。
 */
import { computed, ref, watch } from 'vue'
import { getAskList, postQuestions } from '@/api/classDetails'

const props = withDefaults(
  defineProps<{
    courseId?: Id
    /** 章 id：QuestionFormDTO 必填 */
    chapterId?: Id
    /** 小节 id：QuestionFormDTO 必填，同时决定列表取哪一节 */
    sectionId?: Id
    /** 课程名：跳问答详情时带过去（详情页的「相关问题」卡片要用） */
    courseName?: string
  }>(),
  {
    courseId: '',
    chapterId: '',
    sectionId: '',
    courseName: '',
  },
)

/** 提问表单（与用户端字段一致：标题 / 描述 / 匿名） */
const quest = ref({ title: '', description: '', anonymity: false })
const isSend = computed(
  () => quest.value.title.trim() !== '' && quest.value.description.trim() !== '',
)

const pagingRef = ref<ZPagingRef<Question>>()
const list = ref<Question[]>([])
const loadFailed = ref(false)

const emptyText = computed(() =>
  loadFailed.value ? '加载失败，请检查后端服务' : '本小节还没有人提问～',
)

/** 拉一页问答（z-paging 的 @query）：后端未启动时接口失败，页面走空状态 */
async function queryQuestions(pageNo: number, pageSize: number): Promise<void> {
  loadFailed.value = false
  try {
    const res = await getAskList({
      courseId: props.courseId === '' ? 0 : props.courseId,
      // 选填参数为空时传 undefined，不要传空字符串（后端按字符串解析会报错）
      sectionId: props.sectionId === '' ? undefined : props.sectionId,
      isAsc: true,
      pageNo,
      pageSize,
      onlyMine: false,
    })
    const page = res?.data
    pagingRef.value?.completeByTotal(page?.list ?? [], page?.total ?? 0)
  }
  catch {
    // 拦截器已统一 toast，这里保证不白屏
    loadFailed.value = true
    pagingRef.value?.completeByTotal([], 0)
  }
}

/** 小节变化后重新从第一页拉（用户端是 watch sectionId 触发） */
watch(
  () => props.sectionId,
  () => {
    pagingRef.value?.reload()
  },
)

/** 去问答详情（小程序路径 `pages/askDetails/index`） */
function goDetails(item: Question): void {
  const id = encodeURIComponent(String(item.id))
  const detailsId = encodeURIComponent(String(props.courseId))
  const name = encodeURIComponent(props.courseName)
  uni.navigateTo({ url: `/pages/askDetails/index?id=${id}&detailsId=${detailsId}&name=${name}` })
}

/** 快速提问：QuestionFormDTO 的 courseId / chapterId / sectionId 三个都必填 */
async function submitForm(): Promise<void> {
  if (!isSend.value) {
    uni.showToast({ title: '请输入标题和描述', icon: 'none' })
    return
  }
  if (props.courseId === '' || props.chapterId === '' || props.sectionId === '') {
    // 目录还没选中小节时直接提示，不发注定 400 的请求
    uni.showToast({ title: '请先在目录里选择小节', icon: 'none' })
    return
  }

  try {
    const res = await postQuestions({
      courseId: props.courseId,
      chapterId: props.chapterId,
      sectionId: props.sectionId,
      title: quest.value.title,
      description: quest.value.description,
      anonymity: quest.value.anonymity,
    })
    if (res?.code === 200) {
      uni.showToast({ title: '提问成功', icon: 'none' })
      quest.value.title = ''
      quest.value.description = ''
      quest.value.anonymity = false
      pagingRef.value?.reload()
    }
  }
  catch {
    // 拦截器已统一 toast
  }
}
</script>

<template>
  <view class="fx-fd-col">
    <!-- 问答列表：z-paging（下拉刷新 + 触底加载） -->
    <view class="list-area">
      <z-paging
        ref="pagingRef"
        v-model="list"
        :fixed="false"
        :auto-full-height="false"
        :default-page-size="10"
        :empty-view-text="emptyText"
        @query="queryQuestions"
      >
        <view v-for="item in list" :key="item.id" class="ask-item">
          <view class="fx-al-ct min-w-0">
            <image
              v-if="item.userIcon"
              class="mr-8px h-20px w-20px rounded-full"
              :src="item.userIcon"
              mode="aspectFill"
            />
            <text class="ft-12 ft-cl-des text-ellipsis-1">{{ item.userName || '匿名' }}</text>
          </view>

          <view class="mt-6px ft-14 leading-22px" @click="goDetails(item)">
            {{ item.title }}
          </view>

          <view
            v-if="item.latestReplyContent"
            class="mt-4px ft-14 text-main"
            @click="goDetails(item)"
          >
            最新【{{ item.latestReplyUser }}】的回答
          </view>

          <view class="fx-sb fx-al-ct mt-8px pb-10px divider-b">
            <text class="ft-12 ft-cl-des">{{ item.createTime }}</text>
            <text class="ft-12 ft-cl-2" @click="goDetails(item)">
              回答 {{ item.answerTimes ?? 0 }}
            </text>
          </view>
        </view>
      </z-paging>
    </view>

    <!-- 快速提问 -->
    <view class="mt-10px rounded-8px bg-surface-5 p-10px">
      <u-input v-model="quest.title" :maxlength="64" border="surround" placeholder="请输入问题标题" />
      <view class="mt-8px">
        <u-textarea
          v-model="quest.description"
          :maxlength="500"
          height="200"
          count
          border="surround"
          placeholder="请输入问题描述"
        />
      </view>
      <view class="fx-sb fx-al-ct mt-10px">
        <view class="fx-al-ct">
          <u-checkbox v-model="quest.anonymity">
            <text class="ft-14">匿名提问</text>
          </u-checkbox>
        </view>
        <u-button type="primary" size="small" :disabled="!isSend" @click="submitForm">
          提问
        </u-button>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* 列表区固定高度：z-paging 用 fixed=false 时需要父容器给出高度，页面其余部分照常滚动 */
.list-area {
  height: 50vh;
}

.ask-item {
  padding: 6px 0;
}
</style>
