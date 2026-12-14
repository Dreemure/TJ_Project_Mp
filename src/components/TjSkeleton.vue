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
    <view v-if="avatar" class="tj-skeleton__avatar skeleton-shimmer" />
    <view class="tj-skeleton__content">
      <view
        v-for="n in rows"
        :key="n"
        class="tj-skeleton__line skeleton-shimmer"
        :style="{ width: n === rows ? '60%' : '100%' }"
      />
    </view>
  </view>
</template>

<style scoped lang="scss">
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
}
</style>
