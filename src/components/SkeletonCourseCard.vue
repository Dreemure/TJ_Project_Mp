<template>
  <view class="flex mb-20rpx p-20rpx rounded-16rpx bg-surface" aria-hidden="true">
    <view class="skeleton-shimmer mr-20rpx h-120rpx w-200rpx shrink-0 rounded-12rpx" />
    <view class="flex min-w-0 flex-1 flex-col justify-between py-6rpx">
      <view class="skeleton-shimmer line-wide h-22rpx rounded-8rpx" />
      <view class="skeleton-shimmer line-medium h-22rpx rounded-8rpx" />
      <view class="skeleton-shimmer line-short h-22rpx rounded-8rpx" />
    </view>
  </view>
</template>

<style lang="scss" scoped>
.line-wide {
  width: 88%;
}

.line-medium {
  width: 64%;
}

.line-short {
  width: 42%;
}
</style>
