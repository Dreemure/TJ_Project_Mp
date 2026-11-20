<script setup lang="ts">
import { formatPrice } from '@/api/course'
import CourseCover from './CourseCover.vue'

defineProps<{
  courseId: string
  name: string
  coverUrl: string
  price: number
  summary?: string
}>()
</script>

<template>
  <view class="flex items-center gap-20rpx py-18rpx">
    <view class="h-108rpx w-152rpx shrink-0 overflow-hidden rounded-16rpx">
      <CourseCover :course-id="courseId" :src="coverUrl" />
    </view>
    <view class="min-w-0 flex-1">
      <text class="t-ellipsis-2 block text-28rpx text-ink font-600">{{ name || '课程' }}</text>
      <text v-if="summary" class="mt-6rpx block text-24rpx text-ink-2">{{ summary }}</text>
      <text class="mt-8rpx block text-27rpx text-danger font-600">{{ formatPrice(price) }}</text>
    </view>
  </view>
</template>
