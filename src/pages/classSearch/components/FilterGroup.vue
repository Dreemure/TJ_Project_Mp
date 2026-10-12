<script setup lang="ts">
import type { Id } from '@/api/types'
/**
 * 搜索筛选项（移植自用户端 `TJ_Project_Protal/src/pages/classSearch/components/SearchKey.vue`）。
 *
 * 一行标签（「课程分类 / 收付费」），点击把选中的 id 抛给页面重新搜索。
 * 选中项的比较高亮用 `sameId`：分类 id 可能是雪花号字符串，也可能是小数字，
 * 直接 `===` 会误判（用户端就踩过这个坑）。
 */
import { sameId } from '@/api/types'

/** 一个筛选项：'all' 表示「全部」（不带给后端） */
interface FilterOption {
  id: Id | 'all'
  name: string
}

const props = withDefaults(
  defineProps<{
    /** 分组标题 */
    title?: string
    /** 可选项（第一项固定是「全部」） */
    options?: FilterOption[]
    /** 当前选中项 */
    active?: Id | 'all'
  }>(),
  {
    title: '',
    options: () => [],
    active: 'all',
  },
)

const emit = defineEmits<{ (e: 'select', id: Id | 'all'): void }>()

/** 点击选中：重复点同一项不再触发一次请求 */
function activeHandle(id: Id | 'all'): void {
  if (sameId(props.active, id))
    return
  emit('select', id)
}
</script>

<template>
  <view class="mt-10px fx-al-ct">
    <text class="w-56px shrink-0 ft-12 ft-wt-600">{{ title }}:</text>

    <view class="min-w-0 fx-1 fx-wp">
      <text
        v-for="item in options"
        :key="String(item.id)"
        class="mb-4px mr-8px rounded-4px px-8px py-2px ft-12"
        :class="
          sameId(active, item.id) ? 'bg-[#D5E8FF] ft-cl-main ft-wt-600' : 'ft-cl-2 ft-wt-400'
        "
        @click="activeHandle(item.id)"
      >
        {{ item.name }}
      </text>
    </view>
  </view>
</template>
