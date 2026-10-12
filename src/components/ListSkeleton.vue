<script setup lang="ts">
/**
 * 课程列表骨架屏。
 *
 * 用户端用 `animate-pulse` 的灰块做加载占位；小程序端没有 Tailwind 的 keyframes，
 * 这里用 uview-pro 的 `u-skeleton`（自带渐变动效），保证「后端在请求 / 后端没起」时首屏不是白屏。
 */
withDefaults(
  defineProps<{
    /** 占位条数（首页推荐位用 2，目录 / 列表用 3） */
    count?: number
  }>(),
  {
    count: 3,
  },
)
</script>

<template>
  <view v-for="n in count" :key="n" class="card-pad marg-bt-10">
    <u-skeleton :loading="true" :animate="true" title :rows="2" />
  </view>
</template>
