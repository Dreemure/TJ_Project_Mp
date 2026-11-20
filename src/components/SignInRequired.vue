<script setup lang="ts">
defineProps<{ message: string }>()

function goToLogin(): void {
  uni.navigateTo({ url: '/pages/login/index' })
}
</script>

<template>
  <view class="sign-in-required mx-auto my-32rpx max-w-36rem rounded-20rpx bg-surface px-28rpx py-48rpx text-center">
    <text class="mb-24rpx block text-ink-2">{{ message }}</text>
    <button
      class="sign-in-required__button w-fit rounded-36rpx bg-main px-38rpx text-white"
      @click="goToLogin"
    >
      前往登录
    </button>
  </view>
</template>

<style lang="scss" scoped>
.sign-in-required__button::after {
  border: 0;
}
</style>
