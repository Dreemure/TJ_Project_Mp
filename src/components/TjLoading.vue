<script setup lang="ts">
/**
 * 统一品牌载入态组件（兼容微信小程序与 H5）。
 *
 * - `page`：页面/大卡片首屏载入态，展示品牌插画（`/static/loading-illustration.jpg`）+ 砖红双环动效 + 文案
 * - `inline`：列表底部 / 侧栏 / 小区块的轻量行内载入态（支持 `theme="dark"` 适配深色播放器区域）
 * - `overlay`：全屏半透明磨砂遮罩载入态，适合提交/核对等待
 */
withDefaults(
  defineProps<{
    variant?: 'page' | 'inline' | 'overlay'
    theme?: 'light' | 'dark'
    size?: 'sm' | 'md'
    text?: string
    subtext?: string
    showImage?: boolean
  }>(),
  {
    variant: 'page',
    theme: 'light',
    size: 'md',
    text: '正在加载…',
    subtext: '',
    showImage: true,
  },
)
</script>

<template>
  <view
    v-if="variant === 'overlay'"
    class="tj-loading-overlay"
    aria-live="polite"
    :aria-label="text"
  >
    <view class="tj-loading-overlay__card">
      <view v-if="showImage" class="tj-loading__art-wrap tj-loading__art-wrap--sm">
        <image
          class="tj-loading__art"
          src="/static/loading-illustration.jpg"
          mode="aspectFit"
        />
      </view>
      <view class="tj-loading__row">
        <view class="tj-spinner" />
        <text class="tj-loading__text">{{ text }}</text>
      </view>
      <text v-if="subtext" class="tj-loading__subtext">{{ subtext }}</text>
    </view>
  </view>

  <view
    v-else-if="variant === 'inline'"
    class="tj-loading-inline"
    :class="[`tj-loading-inline--${theme}`, `tj-loading-inline--${size}`]"
    aria-live="polite"
    :aria-label="text"
  >
    <view class="tj-spinner" :class="[`tj-spinner--${theme}`, `tj-spinner--${size}`]" />
    <text class="tj-loading-inline__text">{{ text }}</text>
  </view>

  <view
    v-else
    class="tj-loading-page"
    aria-live="polite"
    :aria-label="text"
  >
    <view v-if="showImage" class="tj-loading__art-wrap">
      <image
        class="tj-loading__art"
        src="/static/loading-illustration.jpg"
        mode="aspectFit"
      />
    </view>
    <view class="tj-loading__row">
      <view class="tj-spinner" />
      <text class="tj-loading__text">{{ text }}</text>
    </view>
    <text v-if="subtext" class="tj-loading__subtext">{{ subtext }}</text>
    <view class="tj-loading__dots">
      <view class="tj-loading__dot tj-loading__dot--1" />
      <view class="tj-loading__dot tj-loading__dot--2" />
      <view class="tj-loading__dot tj-loading__dot--3" />
    </view>
  </view>
</template>

<style scoped lang="scss">
.tj-loading-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 56rpx 32rpx;
  text-align: center;
}

.tj-loading__art-wrap {
  width: 196rpx;
  height: 196rpx;
  margin-bottom: 18rpx;
  border-radius: 36rpx;
  overflow: hidden;
  background-color: #ffffff;
  box-shadow: 0 12rpx 32rpx rgba(185, 71, 53, 0.08);
  animation: tj-float 2.4s ease-in-out infinite;
}

.tj-loading__art-wrap--sm {
  width: 136rpx;
  height: 136rpx;
  margin-bottom: 16rpx;
  border-radius: 28rpx;
}

.tj-loading__art {
  width: 100%;
  height: 100%;
}

.tj-loading__row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14rpx;
}

.tj-loading__text {
  font-size: 28rpx;
  font-weight: 600;
  color: var(--color-text);
}

.tj-loading__subtext {
  margin-top: 8rpx;
  font-size: 23rpx;
  color: var(--color-text-3);
}

.tj-loading__dots {
  display: flex;
  align-items: center;
  gap: 10rpx;
  margin-top: 18rpx;
}

.tj-loading__dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background-color: var(--color-main);
  opacity: 0.28;
  animation: tj-dot-pulse 1.2s ease-in-out infinite;
}

.tj-loading__dot--2 {
  animation-delay: 0.2s;
}

.tj-loading__dot--3 {
  animation-delay: 0.4s;
}

.tj-loading-inline {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 12rpx;
  padding: 12rpx 8rpx;
}

.tj-loading-inline--sm {
  gap: 8rpx;
  padding: 8rpx 4rpx;
}

.tj-loading-inline__text {
  font-size: 25rpx;
  color: var(--color-text-2);
}

.tj-loading-inline--sm .tj-loading-inline__text {
  font-size: 22rpx;
  color: var(--color-text-3);
}

.tj-loading-inline--dark .tj-loading-inline__text {
  color: rgba(255, 255, 255, 0.88);
}

.tj-loading-overlay {
  position: fixed;
  inset: 0;
  z-index: 999;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: rgba(25, 35, 43, 0.28);
  backdrop-filter: blur(4px);
}

.tj-loading-overlay__card {
  min-width: 280rpx;
  max-width: 480rpx;
  padding: 36rpx 40rpx;
  border-radius: 28rpx;
  background-color: var(--color-surface);
  box-shadow: 0 20rpx 48rpx rgba(25, 35, 43, 0.16);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.tj-spinner {
  width: 32rpx;
  height: 32rpx;
  border-radius: 50%;
  border: 4rpx solid var(--color-main-soft);
  border-top-color: var(--color-main);
  border-right-color: var(--color-accent);
  animation: tj-spin 0.85s linear infinite;
  flex-shrink: 0;
}

.tj-spinner--sm {
  width: 24rpx;
  height: 24rpx;
  border-width: 3rpx;
}

.tj-spinner--dark {
  border-color: rgba(255, 255, 255, 0.2);
  border-top-color: #ffffff;
  border-right-color: #ff734f;
}

@keyframes tj-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes tj-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-6rpx);
  }
}

@keyframes tj-dot-pulse {
  0%,
  80%,
  100% {
    opacity: 0.24;
    transform: scale(0.85);
  }
  40% {
    opacity: 1;
    transform: scale(1.1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .tj-loading__art-wrap,
  .tj-loading__dot,
  .tj-spinner {
    animation: none;
  }
}
</style>
