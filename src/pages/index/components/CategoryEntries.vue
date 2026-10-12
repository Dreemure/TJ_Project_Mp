<script setup lang="ts">
/**
 * 首页课程分类入口（移植自用户端 `TJ_Project_Protal/src/components/ClassCategory.vue` 的一级列表）。
 *
 * 用户端是「左侧一级分类 + 鼠标悬浮弹出二三级面板」；小程序没有 hover，
 * 这里把一级分类连同它的前两个二级分类直接平铺（展示的字段与用户端完全一致），
 * 点击沿用用户端的 query 契约：`?type=categoryIdLv1|categoryIdLv2&id=分类id`。
 */
import type { CategoryNode, Id } from '@/api/types'

import EmptyState from '@/components/EmptyState.vue'
import ListSkeleton from '@/components/ListSkeleton.vue'

withDefaults(
  defineProps<{
    /** 分类树（一级分类，children 是二级分类） */
    data?: CategoryNode[]
    /** 是否请求中 */
    loading?: boolean
  }>(),
  {
    data: () => [],
    loading: false,
  },
)

/** 分类层级取值（与用户端 `goSearch(type, id)` 的取值一致） */
type CategoryQueryType = 'categoryIdLv1' | 'categoryIdLv2'

/**
 * 跳搜索页。
 *
 * id 可能是雪花号字符串：拼 URL 时**原样**透传（`Number()` 会截断，筛选条件就错了）。
 */
function goSearch(type: CategoryQueryType, id?: Id): void {
  if (id === undefined || id === null || id === '')
    return
  uni.navigateTo({ url: `/pages/classSearch/index?type=${type}&id=${String(id)}` })
}
</script>

<template>
  <view class="page-card">
    <text class="ft-16 ft-wt-600">课程分类</text>

    <ListSkeleton v-if="loading" :count="2" />

    <template v-else-if="data.length > 0">
      <view
        v-for="(item, index) in data"
        :key="String(item.id)"
        class="pd-tp-10 pd-bt-10"
        :class="index < data.length - 1 ? 'divider-b' : ''"
        @click="goSearch('categoryIdLv1', item.id)"
      >
        <view class="fx-al-ct fx-sb">
          <text class="ft-14 ft-wt-500">{{ item.name }}</text>
          <u-icon name="arrow-right" size="14" color="#80878c" />
        </view>

        <!-- 与用户端一样只展示前两个二级分类，点击带 categoryIdLv2 -->
        <view v-if="item.children && item.children.length > 0" class="mt-4px fx-al-ct ft-12 ft-cl-des">
          <text
            v-for="(child, childIndex) in item.children.slice(0, 2)"
            :key="String(child.id)"
            @click.stop="goSearch('categoryIdLv2', child.id)"
          >
            <text v-if="childIndex > 0" class="px-4px">/</text>
            {{ child.name }}
          </text>
        </view>
      </view>
    </template>

    <!-- 分类拿不到（后端未启动）：给空状态而不是白屏 -->
    <EmptyState v-else desc="暂无课程分类" />
  </view>
</template>
