<template>
  <view aria-hidden="true">
    <view class="skeleton-shimmer h-360rpx w-full" />
    <view class="m-24rpx rounded-16rpx bg-surface p-24rpx">
      <view class="skeleton-shimmer line-title h-38rpx rounded-8rpx" />
      <view class="skeleton-shimmer line-medium mt-18rpx h-24rpx rounded-8rpx" />
      <view class="skeleton-shimmer line-price mt-24rpx h-34rpx rounded-8rpx" />
    </view>
    <view class="m-24rpx rounded-16rpx bg-surface p-24rpx">
      <view class="skeleton-shimmer line-section mb-14rpx h-30rpx rounded-8rpx" />
      <view
        v-for="row in 5"
        :key="row"
        class="skeleton-row h-88rpx flex items-center justify-between"
      >
        <view class="skeleton-shimmer line-row h-24rpx rounded-8rpx" />
        <view class="skeleton-shimmer line-small h-24rpx rounded-8rpx" />
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.skeleton-row {
  border-top: 1rpx solid var(--color-border);
}

.line-title {
  width: 72%;
}

.line-medium {
  width: 48%;
}

.line-price {
  width: 34%;
}

.line-section {
  width: 28%;
}

.line-row {
  width: 52%;
}

.line-small {
  width: 18%;
}
</style>
