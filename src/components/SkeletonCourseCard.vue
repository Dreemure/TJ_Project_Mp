<script setup lang="ts">
/** 课程列表和学习记录共用的卡片骨架。 */
</script>

<template>
  <view class="skeleton-card" aria-hidden="true">
    <view class="skeleton-card__cover shimmer" />
    <view class="skeleton-card__body">
      <view class="skeleton-card__line skeleton-card__line--wide shimmer" />
      <view class="skeleton-card__line skeleton-card__line--medium shimmer" />
      <view class="skeleton-card__line skeleton-card__line--short shimmer" />
    </view>
  </view>
</template>

<style lang="scss" scoped>
.skeleton-card {
  display: flex;
  padding: 20rpx;
  margin-bottom: 20rpx;
  background-color: var(--color-surface);
  border-radius: 16rpx;
}

.skeleton-card__cover {
  flex-shrink: 0;
  width: 200rpx;
  height: 120rpx;
  margin-right: 20rpx;
  border-radius: 12rpx;
}

.skeleton-card__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  padding: 6rpx 0;
}

.skeleton-card__line {
  height: 22rpx;
  border-radius: 8rpx;
}

.skeleton-card__line--wide { width: 88%; }
.skeleton-card__line--medium { width: 64%; }
.skeleton-card__line--short { width: 42%; }

.shimmer {
  background: linear-gradient(90deg, #e9edf2 25%, #f7f8fa 37%, #e9edf2 63%);
  background-size: 400% 100%;
  animation: shimmer 1.4s ease infinite;
}

@keyframes shimmer {
  0% { background-position: 100% 0; }
  100% { background-position: -100% 0; }
}

@media (prefers-reduced-motion: reduce) {
  .shimmer { animation: none; }
}
</style>
