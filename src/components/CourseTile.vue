<script setup lang="ts">
import type { CourseCard } from '@/api/course'
import { courseMeta, formatPrice } from '@/api/course'
import CourseCover from '@/components/CourseCover.vue'

defineProps<{ course: CourseCard }>()

function openCourse(id: string): void {
  uni.navigateTo({ url: `/pages/course/detail?id=${encodeURIComponent(id)}` })
}
</script>

<template>
  <button
    class="card min-w-0 w-full text-left"
    hover-class="opacity-80"
    @click="openCourse(course.id)"
  >
    <view class="h-174rpx">
      <CourseCover
        :course-id="course.id"
        :src="course.coverUrl"
        :label="course.courseType === 1 ? '直播课' : '录播课'"
      />
    </view>
    <view class="fx-col gap-8rpx p-18rpx">
      <text class="t-ellipsis t-28 t-bold text-ink">{{ course.name }}</text>
      <text class="t-ellipsis t-22 text-ink-2">{{ courseMeta(course) }}</text>
      <text class="t-28 t-bold text-danger">{{ formatPrice(course.price) }}</text>
    </view>
  </button>
</template>
