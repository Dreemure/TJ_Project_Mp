<script setup lang="ts">
import type { Id } from '@/api/types'

/**
 * 课程卡片（移植自用户端 `TJ_Project_Protal/src/components/ClassCards.vue`）。
 *
 * 保留：封面 / 课程名 / 讲师 / 节数 / 学习人数 / 价格（后端单位是分，用 amountConversion 转元）。
 * 砍掉（属于"只减少"）：
 *   - `like` 形态（详情页「猜你喜欢」用的是两条写死的演示数据，封面还是站外链接图片，本项目不移植）；
 *   - hover 上移 + 阴影（小程序没有鼠标悬浮态）。
 *
 * 搜索结果的课程名由后端下发 `<em>` 高亮片段：小程序里没有 `v-html`，
 * 用 `rich-text` 渲染 HTML 片段（效果与用户端的 v-html 等价）。
 */
import { computed } from 'vue'
import { amountConversion } from '@/utils/tool'

/**
 * 卡片只用到课程列表项（后端 `CourseVO`）的一部分字段：
 * 声明成结构子集，推荐位 / 搜索结果 / 列表接口的返回都能直接传进来。
 */
interface CourseCardItem {
  id?: Id
  name?: string
  coverUrl?: string
  /** 价格，单位分 */
  price?: number
  teacher?: string
  /** 章节数量 */
  sections?: number
  /** 报名（学习）人数 */
  sold?: number
}

const props = withDefaults(
  defineProps<{
    /** 课程数据 */
    data?: CourseCardItem
    /** 展示形态：default 列表 / search 搜索结果（课程名带高亮片段） */
    type?: 'default' | 'search'
  }>(),
  {
    data: () => ({}),
    type: 'default',
  },
)

/** 价格单位是分，0 视为免费（与用户端 `priceValue === 0 ? '免费'` 口径一致） */
const priceText = computed(() => {
  const price = Number(props.data?.price ?? 0)
  return price === 0 ? '免费' : `￥${amountConversion(price)}`
})

/** 搜索结果形态：课程名要按 HTML 渲染，才能显示后端给的关键词高亮 */
const isSearch = computed(() => props.type === 'search')

/**
 * 跳课程详情。
 *
 * id 可能是雪花号（字符串）也可能是小数字：**原样**拼进 URL，绝不 `Number()`
 * （`Number('1587999779978223618')` 会变成 …600，直接换了一门课）。
 */
function goDetails(): void {
  const id = props.data?.id
  if (id === undefined || id === null || id === '')
    return
  uni.navigateTo({ url: `/pages/classDetails/index?id=${String(id)}` })
}
</script>

<template>
  <view class="card-pad fx-al-ct" @click="goDetails">
    <!-- 封面：加载失败 / 没有封面时留灰底占位，不塌陷 -->
    <view class="h-80px w-110px shrink-0 overflow-hidden rounded-8px bg-surface-2">
      <image v-if="data.coverUrl" :src="data.coverUrl" class="h-full w-full" mode="aspectFill" />
    </view>

    <view class="ml-10px min-w-0 fx-1">
      <rich-text v-if="isSearch" class="line-clamp-2 ft-14 ft-wt-500" :nodes="data.name || ''" />
      <text v-else class="line-clamp-2 ft-14 ft-wt-500">{{ data.name }}</text>

      <view class="mt-4px ft-12 ft-cl-des">
        <text>讲师：</text>
        <text>{{ data.teacher }}</text>
      </view>

      <view class="fx-sb fx-al-ct ft-12 ft-cl-des">
        <text>共{{ data.sections ?? 0 }}节 · 有{{ data.sold ?? 0 }}人在学习</text>
        <text class="ft-16 ft-cl-err ft-wt-600">{{ priceText }}</text>
      </view>
    </view>
  </view>
</template>
