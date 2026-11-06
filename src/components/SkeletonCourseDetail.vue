<script setup lang="ts">
/** 课程详情首次请求的固定结构骨架。 */
</script>

<template>
  <view class="skeleton-detail" aria-hidden="true">
    <view class="skeleton-detail__hero shimmer" />
    <view class="skeleton-detail__card">
      <view class="line line--title shimmer" />
      <view class="line line--medium shimmer" />
      <view class="line line--price shimmer" />
    </view>
    <view class="skeleton-detail__card">
      <view class="line line--section shimmer" />
      <view v-for="row in 5" :key="row" class="skeleton-detail__row">
        <view class="line line--row shimmer" />
        <view class="line line--small shimmer" />
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.skeleton-detail__hero {
  width: 100%;
  height: 360rpx;
}

.skeleton-detail__card {
  padding: 24rpx;
  margin: 24rpx;
  background: var(--color-surface);
  border-radius: 16rpx;
}

.skeleton-detail__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 88rpx;
  border-top: 1rpx solid var(--color-border);
}

.line {
  height: 24rpx;
  border-radius: 8rpx;
}

.line--title { width: 72%; height: 38rpx; }
.line--medium { width: 48%; margin-top: 18rpx; }
.line--price { width: 34%; height: 34rpx; margin-top: 24rpx; }
.line--section { width: 28%; height: 30rpx; margin-bottom: 14rpx; }
.line--row { width: 52%; }
.line--small { width: 18%; }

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
