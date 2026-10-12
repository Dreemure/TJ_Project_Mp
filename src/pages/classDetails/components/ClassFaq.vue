<script setup lang="ts">
/**
 * 常见问题（移植自用户端 `TJ_Project_Protal/src/pages/classDetails/components/Ask.vue`）。
 *
 * 用户端是桌面端 hover 弹出答案气泡、窄屏把答案铺在问题下方；小程序没有 hover，
 * 直接采用用户端窄屏那套排版（问题在上、答案在下），文案一字未改。
 */
/** 常见问题条目（用户端是写死的静态文案，同样不进接口） */
interface FaqItem {
  ask: string
  answer: string
}

withDefaults(
  defineProps<{
    /** 静态的常见问题列表 */
    data?: FaqItem[]
  }>(),
  {
    data: () => [],
  },
)
</script>

<template>
  <view class="page-card">
    <text class="ft-16 ft-wt-600">常见问题</text>

    <view v-for="(item, index) in data" :key="index" class="pd-tp-10">
      <text class="ft-14">· {{ item.ask }}</text>
      <text class="mt-4px block ft-12 ft-cl-des">{{ item.answer }}</text>
    </view>
  </view>
</template>
