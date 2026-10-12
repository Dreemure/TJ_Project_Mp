<script setup lang="ts">
/**
 * 个人中心的「胶囊」标签切换（迁移自 `TJ_Project_Protal/src/pages/personal/components/TableSwitch.vue`）。
 *
 * 选中态由组件内部维护；初始选中第一项**不触发** changeTable —— 页面按自己的默认 tab 拉数据，
 * 组件不再多推一次事件（H5 也是这个约定）。
 *
 * 与 H5 的差异（平台适配，不是"少做"）：
 *   1. H5 的标签项宽度固定 84px（PC 端够宽），小程序屏幕放不下 7 个订单状态，
 *      所以改成「内容宽度 + 横向滚动」（`scroll-view scroll-x`）；
 *   2. 标签类型在本组件里声明（H5 从 `@/components/types` 取）：
 *      端上只有这一处用，没必要再单独建一份全局类型。
 */
import { ref, watch } from 'vue'

/**
 * 标签项：id 用数字（优惠券 1/2/3、订单 0~6、消息用 -1 当「全部」哨兵）。
 * 只在本文件内声明：`<script setup>` 不允许 `export`，页面的 `{ id, name }` 数组结构兼容即可。
 */
interface TableSwitchItem {
  id: number
  name: string
}

const props = withDefaults(
  defineProps<{
    /** 标签项 */
    data?: TableSwitchItem[]
  }>(),
  {
    data: () => [],
  },
)

const emit = defineEmits<{ (e: 'changeTable', id: number): void }>()

const actId = ref<number>()

watch(
  () => props.data,
  (list) => {
    if (list.length === 0)
      return
    // 选中项仍在列表中就不动，避免父组件刷新数据后选中态被重置回第一项
    if (actId.value !== undefined && list.some(item => item.id === actId.value))
      return
    actId.value = list[0]?.id
  },
  { immediate: true },
)

function checkHandle(id: number): void {
  actId.value = id
  emit('changeTable', id)
}
</script>

<template>
  <scroll-view class="w-full whitespace-nowrap" scroll-x>
    <view class="whitespace-nowrap">
      <view
        v-for="item in data"
        :key="item.id"
        class="mr-10px inline-block rounded-20px px-12px py-5px text-center ft-14"
        :class="actId === item.id ? 'bg-ink text-white' : 'text-ink-2'"
        @click="checkHandle(item.id)"
      >
        {{ item.name }}
      </view>
    </view>
  </scroll-view>
</template>
