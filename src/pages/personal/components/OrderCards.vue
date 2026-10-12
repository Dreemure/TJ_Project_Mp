<script setup lang="ts">
import type { OrderDetailVO } from '@/api/order'

import type { Id } from '@/api/types'
/**
 * 我的订单 - 订单里的课程明细行
 * （迁移自 `TJ_Project_Protal/src/pages/personal/components/OrderCards.vue`）。
 *
 * 与 H5 的差异（只减少，不新增）：
 *   1. H5 是「一次渲染整份明细」，端上改成**一条明细一个组件实例**（列表循环在页面上）；
 *   2. 点击跳课程详情：H5 是 `/classDetails?id=`，本项目是 `/pages/classDetails/index?id=`；
 *      课程 id 是雪花号（字符串），原样透传、不做数值化。
 *
 * 字段口径不变：课程名是后端 `OrderDetailVO.name`（不是 courseName），价格单位是分。
 */
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 订单明细（字段全部可选，后端不可用时模板也要能渲染） */
    data?: Partial<OrderDetailVO>
  }>(),
  {
    data: () => ({}),
  },
)

const courseName = computed(() => props.data.name ?? '')

/** 价格单位是分，0 视为免费（与 H5 展示保持一致） */
const priceText = computed(() => {
  const price = Number(props.data.price ?? 0)
  return price === 0 ? '免费' : `¥${(price / 100).toFixed(2)}`
})

/** id 可用性判断：id 是 `Id`（雪花号是字符串），运行时仍可能给空串 / null */
const hasId = (id: Id | undefined | null): boolean => id !== undefined && id !== null && id !== ''

function goDetails(): void {
  const courseId = props.data.courseId
  if (!hasId(courseId))
    return
  uni.navigateTo({ url: `/pages/classDetails/index?id=${String(courseId)}` })
}
</script>

<template>
  <view class="fx-al-ct py-8px" @click="goDetails">
    <image :src="data.coverUrl" class="mr-10px h-52px w-92px shrink-0 rounded-8px" mode="aspectFill" />
    <view class="min-w-0 flex-1 ft-14">
      <view class="text-ellipsis-1 ft-wt-500">
        {{ courseName }}
      </view>
      <view>{{ priceText }}</view>
    </view>
  </view>
</template>
