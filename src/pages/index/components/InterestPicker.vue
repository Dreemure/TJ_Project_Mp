<script setup lang="ts">
import type { CategoryNode, Id } from '@/api/types'

/**
 * 设置学习兴趣（移植自用户端 `TJ_Project_Protal/src/pages/main/components/CheckInterest.vue`）。
 *
 * 一级分类分组平铺二级分类，点选 / 取消，**最多 6 个**（用户端硬编码 6，这里保持同一口径）；
 * 超出时弹「知道了」提示（用户端是 ElMessageBox.alert，小程序端用 `uni.showModal`）。
 *
 * 每次点选都把**新数组**抛给页面（用户端同样如此），页面拿到的永远是明确的新值。
 */
import { ref, watch } from 'vue'
import { sameId } from '@/api/types'

import EmptyState from '@/components/EmptyState.vue'

const props = withDefaults(
  defineProps<{
    /** 分类树（一级分类，children 为二级分类） */
    data?: CategoryNode[]
    /** 已选中的兴趣 id（雪花号是字符串，所以是 Id） */
    initValue?: Id[]
  }>(),
  {
    data: () => [],
    initValue: () => [],
  },
)

const emit = defineEmits<{ (e: 'setInterestList', ids: Id[]): void }>()

/** 最多可选兴趣数（与用户端一致） */
const MAX_INTEREST = 6

/** 当前选中项；整体替换而不是原地修改，避免依赖数组的原地变更追踪 */
const selected = ref<Id[]>([...props.initValue])

// 页面重新拉取兴趣（保存成功后再次打开弹窗）时同步选中态
watch(
  () => props.initValue,
  (ids) => {
    selected.value = [...ids]
  },
)

/** 是否已选中：id 可能是字符串 / 数字，统一用 sameId 比较 */
const isActive = (id: Id): boolean => selected.value.some(item => sameId(item, id))

/** 点选 / 取消 */
function activeHandle(id: Id): void {
  const rest = selected.value.filter(item => !sameId(item, id))

  // 长度没变说明原来没选中：走「新增」分支；到上限就只提示不改选中态
  if (rest.length === selected.value.length) {
    if (rest.length >= MAX_INTEREST) {
      uni.showModal({
        title: '提示：',
        content: `最多可以选择${MAX_INTEREST}个兴趣哦`,
        showCancel: false,
        confirmText: '知道了',
      })
      return
    }
    rest.push(id)
  }

  selected.value = rest
  emit('setInterestList', [...rest])
}
</script>

<template>
  <EmptyState v-if="data.length === 0" desc="暂无可选兴趣" />

  <!-- 兴趣可能有十几组，弹窗里限高自己滚，避免把底部按钮顶出屏幕 -->
  <scroll-view v-else scroll-y class="max-h-50vh">
    <view v-for="item in data" :key="String(item.id)" class="marg-bt-10">
      <text class="ft-12 ft-cl-des">{{ item.name }}</text>

      <view class="mt-4px fx-wp">
        <text
          v-for="child in item.children ?? []"
          :key="String(child.id)"
          class="marg-bt-10 marg-rt-10 rounded-16px border border-solid px-12px py-4px ft-12"
          :class="
            isActive(child.id)
              ? 'border-main bg-[#D5E8FF] ft-cl-main'
              : 'border-surface-2 bg-surface-5 ft-cl-1'
          "
          @click="activeHandle(child.id)"
        >
          {{ child.name }}
        </text>
      </view>
    </view>
  </scroll-view>
</template>
