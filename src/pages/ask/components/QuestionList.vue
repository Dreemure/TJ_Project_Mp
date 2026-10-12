<script setup lang="ts">
import type { Question } from '@/api/classDetails'

import type { Id } from '@/api/types'
/**
 * 课程问答列表（新增于小程序端：用户端的 `pages/ask/index.vue` 只有发布表单，
 * 问题列表原本挂在学习页的问答模块里。**只减少功能的前提下这是功能搬迁而不是新增** ——
 * 小程序端砍掉了「我的收藏」「我的考试」，问答入口只剩这一页，
 * 所以把 `getAskList` 的列表放到这里，点击进入问答详情）。
 *
 * 分页契约：`pageNo` / `pageSize` + `PageDTO`，由 z-paging 驱动（下拉刷新 + 触底加载）。
 */
import { computed, ref, watch } from 'vue'
import { getAskList } from '@/api/classDetails'

const props = withDefaults(
  defineProps<{
    courseId?: Id
    /** 课程名：跳问答详情时带上（详情页的「相关问题」卡片要用） */
    courseName?: string
    /** 外部触发刷新的计数（提问成功后父页面 +1，列表回到第一页） */
    refreshKey?: number
  }>(),
  {
    courseId: '',
    courseName: '',
    refreshKey: 0,
  },
)

const pagingRef = ref<ZPagingRef<Question>>()
const list = ref<Question[]>([])
const loadFailed = ref(false)

const emptyText = computed(() =>
  loadFailed.value ? '加载失败，请检查后端服务' : '这门课还没有人提问，快来提第一个问题～',
)

/** 拉一页问答（z-paging 的 @query）：后端未启动时接口失败，页面走空状态而不是白屏 */
async function queryQuestions(pageNo: number, pageSize: number): Promise<void> {
  if (String(props.courseId) === '') {
    // 没有课程 id 时不发请求（后端会把 courseId 解析成 0，查不到也无意义）
    pagingRef.value?.completeByTotal([], 0)
    return
  }
  loadFailed.value = false
  try {
    const res = await getAskList({
      courseId: props.courseId,
      isAsc: false,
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

// 提问成功后刷新列表
watch(
  () => props.refreshKey,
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
</script>

<template>
  <view class="page-card">
    <view class="fx-sb fx-al-ct pb-10px divider-b">
      <text class="ft-16 ft-wt-600">课程问答</text>
      <text class="ft-12 ft-cl-des">点击问题查看回答</text>
    </view>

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
        <view v-for="item in list" :key="item.id" class="ask-item" @click="goDetails(item)">
          <view class="fx-sb fx-al-ct">
            <view class="fx-al-ct min-w-0">
              <image
                v-if="item.userIcon"
                class="mr-8px h-24px w-24px rounded-full"
                :src="item.userIcon"
                mode="aspectFill"
              />
              <text class="ft-12 ft-cl-des text-ellipsis-1">{{ item.userName || '匿名' }}</text>
            </view>
            <text class="ml-10px shrink-0 ft-12 ft-cl-des">{{ item.createTime }}</text>
          </view>

          <view class="mt-6px ft-14 leading-22px text-ellipsis-2">
            {{ item.title }}
          </view>

          <view v-if="item.description" class="mt-4px ft-12 ft-cl-des text-ellipsis-2">
            {{ item.description }}
          </view>

          <view v-if="item.latestReplyContent" class="mt-6px ft-12 text-main">
            最新【{{ item.latestReplyUser }}】的回答
          </view>

          <view class="fx-sb fx-al-ct mt-8px pb-10px divider-b">
            <text class="ft-12 ft-cl-des">回答 {{ item.answerTimes ?? 0 }}</text>
            <text class="ft-12 text-main">查看详情</text>
          </view>
        </view>
      </z-paging>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* 列表区固定高度：z-paging 用 fixed=false 时需要父容器给出高度 */
.list-area {
  height: 60vh;
}

.ask-item {
  padding: 8px 0;
}
</style>
