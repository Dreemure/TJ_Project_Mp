<script setup lang="ts">
import TjIcon from '@/components/TjIcon.vue'

/**
 * 空态：统一图标 + 文案 + 可选操作。
 */
withDefaults(
  defineProps<{
    icon?: string
    text?: string
    actionText?: string
  }>(),
  {
    icon: 'info',
    text: '暂无内容',
    actionText: '',
  },
)

const emit = defineEmits<{
  (e: 'action'): void
}>()
</script>

<template>
  <view class="tj-empty">
    <TjIcon :name="icon" :size="88" color="#c0c4cc" />
    <text class="tj-empty__text">{{ text }}</text>
    <slot />
    <view v-if="actionText" class="tj-empty__action" @tap="emit('action')">
      {{ actionText }}
    </view>
  </view>
</template>

<style scoped lang="scss">
.tj-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20rpx;
  padding: 120rpx 40rpx;
}

.tj-empty__text {
  font-size: 26rpx;
  color: var(--color-text-3);
}

.tj-empty__action {
  margin-top: 8rpx;
  padding: 12rpx 40rpx;
  border-radius: 999rpx;
  background: var(--color-main-soft);
  color: var(--color-main);
  font-size: 26rpx;
}
</style>
