<script setup lang="ts">
/**
 * 轻量骨架屏：头像块 + 若干行。
 */
withDefaults(
  defineProps<{
    rows?: number
    avatar?: boolean
  }>(),
  {
    rows: 3,
    avatar: true,
  },
)
</script>

<template>
  <view class="tj-skeleton">
    <view v-if="avatar" class="tj-skeleton__avatar" />
    <view class="tj-skeleton__content">
      <view
        v-for="n in rows"
        :key="n"
        class="tj-skeleton__line"
        :style="{ width: n === rows ? '60%' : '100%' }"
      />
    </view>
  </view>
</template>

<style scoped>
.tj-skeleton {
  display: flex;
  gap: 20rpx;
  padding: 24rpx;
  background: var(--color-surface);
  border-radius: var(--radius);
}

.tj-skeleton__avatar {
  width: 96rpx;
  height: 96rpx;
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  animation: tj-pulse 1.2s ease-in-out infinite;
}

.tj-skeleton__content {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.tj-skeleton__line {
  height: 24rpx;
  border-radius: 8rpx;
  background: var(--color-surface-2);
  animation: tj-pulse 1.2s ease-in-out infinite;
}

@keyframes tj-pulse {
  0%,
  100% {
    opacity: 0.6;
  }
  50% {
    opacity: 1;
  }
}
</style>
