<script setup lang="ts">
import type { CourseBaseInfo, CourseTeacher } from '@/api/classDetails'

/**
 * 课程介绍（移植自用户端 `TJ_Project_Protal/src/pages/classDetails/components/ClassAbout.vue`）。
 *
 * 保留：课程简介 / 授课老师 / 课程详情。
 * 砍掉（属于"只减少"）：
 *   - 「适学人群」：后端 `CourseBaseInfoVO` **没有** `usePeople` 字段，用户端这一节始终渲染空内容，
 *     小程序端不再保留一个永远为空的标题；
 *   - 讲师轮播（用户端是 PrimeVue Carousel 一组两位老师翻页）：小程序端直接竖排列出全部讲师，
 *     信息不丢，少一套翻页交互。
 *
 * 为什么「课程详情」用 `rich-text`：后端 `detail` 是富文本 HTML，
 * 用 `text` 渲染会把标签当字面量显示出来（用户端是纯文本容器 + whitespace-pre-line）。
 */
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 课程基本信息（取不到时传 undefined，整块走空状态） */
    data?: CourseBaseInfo
    /** 授课老师（页面已过滤掉 isShow === false 的） */
    teachers?: CourseTeacher[]
  }>(),
  {
    teachers: () => [],
  },
)

/** 课程简介：后端字段名是 introduce（不是 description） */
const introduce = computed(() => props.data?.introduce ?? '')
/** 课程详情：富文本 HTML */
const detail = computed(() => props.data?.detail ?? '')
</script>

<template>
  <view class="ft-14 leading-24px">
    <text class="mt-10px block ft-18 ft-wt-600">课程简介</text>
    <text v-if="introduce" class="mt-8px block">{{ introduce }}</text>
    <text v-else class="mt-8px block ft-cl-des">暂无课程简介</text>

    <text class="mt-10px block ft-18 ft-wt-600">授课老师</text>
    <text v-if="teachers.length === 0" class="mt-8px block ft-cl-des">暂无讲师信息</text>
    <view
      v-for="item in teachers"
      :key="String(item.id)"
      class="mt-10px rounded-8px bg-surface-5 p-10px"
    >
      <view class="fx-al-ct">
        <image
          v-if="item.icon"
          :src="item.icon"
          class="mr-10px h-40px w-40px shrink-0 rounded-full"
          mode="aspectFill"
        />
        <view class="min-w-0 fx-fd-col">
          <text class="ft-14 ft-wt-500">{{ item.name }}</text>
          <text class="ft-12 ft-cl-des">{{ item.job }}</text>
        </view>
      </view>
      <text v-if="item.introduce" class="mt-4px block ft-12">{{ item.introduce }}</text>
    </view>

    <text class="mt-10px block ft-18 ft-wt-600">课程详情</text>
    <view v-if="detail" class="mt-8px">
      <rich-text :nodes="detail" />
    </view>
    <text v-else class="mt-8px block ft-cl-des">暂无课程详情</text>
  </view>
</template>
