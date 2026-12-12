<script setup lang="ts">
import UniIcons from '@dcloudio/uni-ui/lib/uni-icons/uni-icons.vue'

/**
 * 统一图标入口。
 *
 * 页面只依赖 TjIcon，底层用 uni-icons；以后换图标库只需改这里。
 */
withDefaults(
  defineProps<{
    name: string
    size?: number
    color?: string
  }>(),
  {
    size: 36,
    color: '#999999',
  },
)
</script>

<template>
  <UniIcons :type="name" :size="size" :color="color" />
</template>
