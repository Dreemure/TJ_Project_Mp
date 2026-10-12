<script setup lang="ts">
/**
 * 区块标题（移植自用户端 `TJ_Project_Protal/src/components/MainTitle.vue`）。
 *
 * 标题 + 右侧「更多」入口；用户端 `moreUrl` 默认就是搜索页，这里换成小程序页面路径。
 * 小程序没有 `vue-router`，所以用 `uni.navigateTo`（搜索页不是 tab 页，可以 navigateTo）。
 */
const props = withDefaults(
  defineProps<{
    /** 标题文案 */
    title?: string
    /** 是否展示「更多」入口 */
    more?: boolean
    /** 「更多」跳转地址 */
    moreUrl?: string
  }>(),
  {
    title: '课程标题',
    more: true,
    moreUrl: '/pages/classSearch/index',
  },
)

function goMore(): void {
  uni.navigateTo({ url: props.moreUrl })
}
</script>

<template>
  <view class="marg-bt-10 fx-al-ct fx-sb">
    <text class="ft-18 ft-wt-600">{{ title }}</text>
    <view v-if="more" class="fx-al-ct" @click="goMore">
      <text class="ft-12 ft-cl-des">更多</text>
      <u-icon name="arrow-right" size="12" color="#80878c" />
    </view>
  </view>
</template>
