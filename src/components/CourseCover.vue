<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { coverColor } from '@/api/course'

const props = defineProps<{
  src?: string | null
  courseId: string
  label?: string
}>()

const imageFailed = ref(false)
const imageSource = computed(() => {
  const url = props.src?.trim()
  return url && /^(?:https?:\/\/|\/static\/)/i.test(url) ? url : ''
})

watch(imageSource, () => {
  imageFailed.value = false
})
</script>

<template>
  <view
    class="relative h-full w-full fx-ct overflow-hidden"
    :style="{ backgroundColor: coverColor(courseId) }"
  >
    <image
      v-if="imageSource && !imageFailed"
      class="h-full w-full"
      :src="imageSource"
      mode="aspectFill"
      @error="imageFailed = true"
    />
    <view v-else class="fx-col items-center gap-8rpx text-ink-2">
      <u-icon name="play-circle" size="44" />
      <text v-if="label" class="t-20">{{ label }}</text>
    </view>
  </view>
</template>
