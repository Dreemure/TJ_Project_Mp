<script setup lang="ts">
/**
 * 排序条（移植自用户端 `TJ_Project_Protal/src/pages/classSearch/components/SortBar.vue`）。
 *
 * 用户端把它放在搜索页组件目录里；小程序端的课程列表 / 搜索页都要用，
 * 所以提到公共组件目录。选中项由组件自己维护，点击把排序字段抛给页面重新请求。
 */
import { ref } from 'vue'

/** 排序项：key 是展示文案，value 是后端 sortBy 字段（'all' 表示推荐，不传排序） */
interface SortOption {
  key: string
  value: string
}

withDefaults(
  defineProps<{
    /** 排序项 */
    data?: SortOption[]
  }>(),
  {
    data: () => [],
  },
)

const emit = defineEmits<{ (e: 'sortHandle', value: string): void }>()

/** 当前选中的排序字段，默认「推荐」(all) */
const activeKey = ref('all')

/** 点击选中：重复点击同一项不再请求一次 */
function activeHandle(value: string): void {
  if (activeKey.value === value)
    return
  activeKey.value = value
  emit('sortHandle', value)
}
</script>

<template>
  <view class="fx-al-ct fx-wp">
    <text
      v-for="item in data"
      :key="item.value"
      class="marg-bt-10 marg-rt-10 rounded-20px px-14px py-4px ft-12"
      :class="activeKey === item.value ? 'bg-main ft-cl-wt ft-wt-600' : 'bg-surface-5 ft-cl-2'"
      @click="activeHandle(item.value)"
    >
      {{ item.key }}
    </text>
  </view>
</template>
