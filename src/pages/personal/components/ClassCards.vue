<script setup lang="ts">
import type { LearningLessonVO } from '@/api/class'
import type { Id } from '@/api/types'

/**
 * 我的课程 - 课表行（迁移自 `TJ_Project_Protal/src/pages/personal/components/ClassCards.vue`）。
 *
 * 与 H5 的差异（只减少，不新增）：
 *   1. 砍掉「创建计划 / 修改计划 / 删除课程」三个按钮及其 `planHandle` 事件：
 *      它们要配一个每周节数弹窗（`creatPlans`）与破坏性的 `delMyClass`，
 *      属于网页端的重度操作，端上只保留「去学习」；
 *   2. H5 的两种形态（最近学习 type=1 / 全部课程 type=2）在端上分开：
 *      「最近学习」由 `myClass.vue` 自己渲染，本组件只负责课表行（type=2 的形态）；
 *   3. H5 用 CSS 的 object-fit 裁封面，小程序的 `image` 必须显式写 `mode="aspectFill"`；
 *   4. 字段口径不变：封面 `courseCoverUrl`、进度 `learnedSections` / `sections`（后端 `LearningLessonVO`）。
 */
import dayjs from 'dayjs'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 课表行（字段全部可选，后端不可用 / 字段缺失时模板也要能渲染） */
    data?: Partial<LearningLessonVO>
  }>(),
  {
    data: () => ({}),
  },
)

const coverUrl = computed(() => props.data.courseCoverUrl ?? '')
const learnedSections = computed(() => Number(props.data.learnedSections ?? 0))
const totalSections = computed(() => Number(props.data.sections ?? 0))

/**
 * 有效日期：`createTime - expireTime`，缺 `expireTime` 即「永久有效」（与 H5 算法一致）。
 * H5 直接 `new Date(createTime).toLocaleDateString()` 会渲染出 Invalid Date，这里补了有效性判断。
 */
const termText = computed(() => {
  const expire = dayjs(props.data.expireTime)
  if (!props.data.expireTime || !expire.isValid())
    return '永久有效'

  const create = dayjs(props.data.createTime)
  return create.isValid()
    ? `${create.format('YYYY-MM-DD')} - ${expire.format('YYYY-MM-DD')}`
    : expire.format('YYYY-MM-DD')
})

/** 状态 0 未学习 / 1 学习中 / 2 已学完 / 3 已失效（与后端 `LearningLessonVO.status` 一致） */
const invalid = computed(() => props.data.status === 3)
const learnText = computed(() => {
  if (props.data.status === 0)
    return '马上学习'
  if (props.data.status === 2)
    return '重新学习'
  return '继续学习'
})

/** id 可用性判断：id 是 `Id`（雪花号是字符串），运行时仍可能给空串 / null */
const hasId = (id: Id | undefined | null): boolean => id !== undefined && id !== null && id !== ''

/** 去学习页：老项目 `/learning/index?id=xxx`，本项目是 `/pages/learning/index?id=xxx` */
function goLearning(): void {
  const courseId = props.data.courseId
  if (invalid.value || !hasId(courseId))
    return
  uni.navigateTo({ url: `/pages/learning/index?id=${String(courseId)}` })
}
</script>

<template>
  <view
    class="fx-al-ct border-b border-solid border-surface-2 py-12px last:border-b-0"
    :class="invalid ? 'opacity-60' : ''"
    @click="goLearning"
  >
    <image :src="coverUrl" class="h-66px w-118px shrink-0 rounded-8px" mode="aspectFill" />

    <view class="ml-10px min-w-0 flex-1 ft-12">
      <view class="text-ellipsis-1 ft-14 ft-wt-500">
        {{ data.courseName }}
      </view>
      <view>
        <text class="text-ink-3">有效日期：</text>
        <text>{{ termText }}</text>
      </view>
      <view>
        <text class="text-ink-3">已学习：</text>
        <text class="text-main">{{ learnedSections }}</text>
        <text> / {{ totalSections }}</text>
      </view>
      <view v-if="data.latestSectionName">
        <text class="text-ink-3">正在学习：</text>
        <text>第{{ data.latestSectionIndex ?? 1 }}节 {{ data.latestSectionName }}</text>
      </view>
    </view>

    <!-- 已失效的课不给学习入口（H5 也是这么判的） -->
    <view v-if="!invalid" class="ml-8px shrink-0" @click.stop="goLearning">
      <u-button type="primary" size="mini" shape="circle" :text="learnText" />
    </view>
  </view>
</template>
