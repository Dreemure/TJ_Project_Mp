<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { coverColor } from '@/api/course'

const props = defineProps<{
  src?: string | null
  courseId: string
  label?: string
}>()

const imageFailed = ref(false)
const imageLoaded = ref(false)
const imageSource = computed(() => {
  const url = props.src?.trim()
  return url && /^(?:https?:\/\/|\/static\/)/i.test(url) ? url : ''
})

watch(imageSource, () => {
  imageFailed.value = false
  imageLoaded.value = false
})
</script>

<template>
  <view
    class="course-cover relative h-full w-full overflow-hidden"
    :style="{ backgroundColor: coverColor(courseId) }"
  >
    <!-- 品牌占位载入图：远端封面加载前或加载失败时平稳承接，避免纯色闪屏 -->
    <image
      class="course-cover__placeholder"
      src="/static/cover-placeholder.jpg"
      mode="aspectFill"
    />

    <!-- 封面加载中的柔光扫过动效 -->
    <view
      v-if="imageSource && !imageLoaded && !imageFailed"
      class="course-cover__shimmer"
    />

    <image
      v-if="imageSource && !imageFailed"
      class="course-cover__img"
      :class="{ 'course-cover__img--ready': imageLoaded }"
      :src="imageSource"
      mode="aspectFill"
      @load="imageLoaded = true"
      @error="imageFailed = true"
    />

    <view v-if="(!imageSource || imageFailed) && label" class="course-cover__badge">
      <text class="course-cover__badge-text">{{ label }}</text>
    </view>
  </view>
</template>

<style scoped lang="scss">
.course-cover__placeholder {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.course-cover__shimmer {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    110deg,
    rgba(255, 255, 255, 0) 25%,
    rgba(255, 255, 255, 0.45) 45%,
    rgba(255, 255, 255, 0) 65%
  );
  background-size: 260% 100%;
  animation: cover-shimmer 1.35s ease-in-out infinite;
  pointer-events: none;
}

.course-cover__img {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  opacity: 0;
  transition: opacity 0.24s ease;
}

.course-cover__img--ready {
  opacity: 1;
}

.course-cover__badge {
  position: absolute;
  left: 12rpx;
  bottom: 12rpx;
  z-index: 2;
  padding: 4rpx 14rpx;
  border-radius: 999rpx;
  background-color: rgba(25, 35, 43, 0.56);
}

.course-cover__badge-text {
  font-size: 20rpx;
  color: #ffffff;
}

@keyframes cover-shimmer {
  from {
    background-position: 120% 0;
  }
  to {
    background-position: -120% 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .course-cover__shimmer {
    animation: none;
  }
  .course-cover__img {
    transition: none;
  }
}
</style>
