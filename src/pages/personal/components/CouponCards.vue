<script setup lang="ts">
import type { CouponVO } from '@/api/class'
/**
 * 我的优惠券 - 券卡片（迁移自 `TJ_Project_Protal/src/components/CouponCards.vue`）。
 *
 * 与 H5 的差异（只减少，不新增）：
 *   1. H5 是「一次渲染整份券列表」（`v-for` 在组件内部），端上配合 z-paging 的分页列表，
 *      改成**一张券一个组件实例**，列表循环仍在页面上；
 *   2. 面额区的缺口造型在 H5 里是设计稿切图（`@/assets/bg_yhq1.png` 做背景），
 *      小程序主包不放这张图（包体积，且切图属于端上资源），改用纯 CSS 的渐变 + 圆角；
 *   3. 「去使用」跳搜索页（与 H5 一致：`/pages/classSearch/index`）。
 *
 * 券对象就是后端 `CouponVO`：金额单位是分，`rule` 是页面用 `formatRule` 现算出来的展示字段
 * （后端不返回规则文案）。
 */
import dayjs from 'dayjs'

import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 一张券（`rule` 由页面用 `formatRule` 现算） */
    data?: Partial<CouponVO> & { rule?: string }
    /** 券状态（沿用 H5 的 type）：1 未使用，只有未使用的券才展示「去使用」 */
    type?: number
  }>(),
  {
    data: () => ({}),
    type: 1,
  },
)

/** 满减类券：1 每满减 / 3 无门槛 / 4 满减 —— 展示「￥ 面额」（与 H5 的判据一致） */
const isAmountCoupon = computed(() =>
  [1, 3, 4].includes(Number(props.data.discountType ?? 0)),
)

/** 折扣类券：2 折扣 —— 展示「X 折」 */
const isDiscountCoupon = computed(() => Number(props.data.discountType ?? 0) === 2)

/** 面额（分 → 元），老项目直接整除不做补零，保持一致 */
const amountOf = computed(() => Number(props.data.discountValue ?? 0) / 100)

/** 折扣值（10 倍值 → 折），如 85 → 8.5 */
const rateOf = computed(() => Number(props.data.discountValue ?? 0) / 10)

/**
 * 有效日期：优先固定天数，其次到期时间。
 * H5 这里不判空直接 `moment(undefined).format()`，会渲染出 Invalid Date，这里给了安全兜底。
 */
const termText = computed(() => {
  if (props.data.termDays)
    return `${props.data.termDays}天`

  const end = dayjs(props.data.termEndTime)
  // 老项目用的是 12 小时制 hh，这里用 24 小时制 HH，避免「下午 3 点显示 03」
  if (props.data.termEndTime && end.isValid())
    return end.format('YYYY-MM-DD HH:mm:ss')

  return '长期有效'
})

/** 去使用：H5 跳它自己的搜索页，本项目搜索页是 `/pages/classSearch/index` */
function goSearch(): void {
  uni.navigateTo({ url: '/pages/classSearch/index' })
}
</script>

<template>
  <view class="mb-10px flex overflow-hidden rounded-8px border border-solid border-surface-2 bg-white">
    <!-- 面额区：满减类 / 折扣类 -->
    <view
      v-if="isAmountCoupon || isDiscountCoupon"
      class="fx-cl-ct h-100px w-110px shrink-0 bg-gradient-to-r from-main to-hover px-8px text-center text-white"
    >
      <view v-if="isAmountCoupon">
        <text class="ft-12">￥</text>
        <text class="ft-20 ft-wt-600">{{ amountOf }}</text>
      </view>
      <view v-else>
        <text class="ft-20 ft-wt-600">{{ rateOf }}</text>
        <text class="ft-12">折</text>
      </view>
      <view class="ft-12">
        {{ data.rule }}
      </view>
    </view>

    <!-- 券信息 -->
    <view class="min-w-0 flex-1 py-8px pl-12px ft-12">
      <view class="text-ellipsis-1 mb-6px ft-16 ft-wt-500">
        {{ data.name }}
      </view>
      <view>
        <text class="text-ink-3">适用平台：</text>
        <text>{{ data.specific ? '限定分类' : '全部课程' }}</text>
      </view>
      <view>
        <text class="text-ink-3">有效日期：</text>
        <text>{{ termText }}</text>
      </view>
    </view>

    <!-- 操作区：仅未使用的券给「去使用」 -->
    <view v-if="type === 1" class="fx-ct shrink-0 pr-12px">
      <u-button type="primary" size="mini" shape="circle" text="去使用" @click="goSearch" />
    </view>
  </view>
</template>
