<script setup lang="ts">
/**
 * 个人中心卡片标题（迁移自 `TJ_Project_Protal/src/pages/personal/components/CardsTitle.vue`）。
 *
 * 左侧标题 + 右侧插槽：H5 在「消息中心」卡片里把「未读 N 条 / 全部已读」塞进插槽，
 * 所以插槽与标题同一行两端对齐。
 */
withDefaults(
  defineProps<{
    /** 卡片标题 */
    title?: string
  }>(),
  {
    title: '',
  },
)
</script>

<template>
  <view class="fx-sb fx-al-ct ft-18 ft-wt-600">
    <text>{{ title }}</text>
    <slot />
  </view>
</template>
