<script setup lang="ts">
import type { AskRouteQuery } from './components/types'
import { onLoad } from '@dcloudio/uni-app'

/**
 * 问答（移植自 H5 `pages/ask/index.vue` + 学习页问答模块）。
 *
 * 契约：`/pages/ask/index?id=<课程id>&queryId=<问题id>&type=edit&title=<课程名>`
 *   - `type=edit` 表示编辑已有问题（此时 `queryId` 是要改的问题 id）；
 *   - 不带 `type` 就是发布新问题。
 *
 * 与用户端的差异：
 *   1. 用户端这一页只有发布表单（问题列表挂在学习页的问答模块里），
 *      小程序端把该列表搬到这里（问答入口只剩这一页），列表用 z-paging 分页；
 *   2. 用户端提交成功跳 `/result/success`（小程序端没有这个页面），改成返回上一页。
 */
import { ref } from 'vue'
import AskCareful from './components/AskCareful.vue'
import AskForm from './components/AskForm.vue'
import QuestionList from './components/QuestionList.vue'

definePage({
  style: {
    navigationBarTitleText: '问答',
  },
})

/** 路由参数（id / queryId 都是字符串形态的 id，雪花号不能数值化） */
const query = ref<AskRouteQuery>({})

/** 提问成功后 +1，通知列表刷新 */
const refreshKey = ref(0)

/** 路由参数取值：query 里的值一定是字符串，缺失时给空串 */
function readQuery(params: Record<string, unknown> | undefined, key: string): string {
  const raw = params?.[key]
  return typeof raw === 'string' ? raw : ''
}

onLoad((params) => {
  query.value = {
    id: readQuery(params, 'id'),
    queryId: readQuery(params, 'queryId'),
    type: readQuery(params, 'type'),
    title: readQuery(params, 'title'),
  }
})

/** 表单提交成功：刷新下方的课程问答列表 */
function onSubmitted(): void {
  refreshKey.value += 1
}
</script>

<template>
  <view class="page-wrap">
    <!-- 发布 / 编辑问题 -->
    <AskForm
      :course-id="query.id ?? ''"
      :course-title="query.title ?? ''"
      :is-edit="query.type === 'edit'"
      :query-id="query.queryId ?? ''"
      @submitted="onSubmitted"
    />

    <!-- 课程问答列表 -->
    <QuestionList
      :course-id="query.id ?? ''"
      :course-name="query.title ?? ''"
      :refresh-key="refreshKey"
    />

    <!-- 提问注意事项（用户端是右侧栏卡片） -->
    <AskCareful />
  </view>
</template>
