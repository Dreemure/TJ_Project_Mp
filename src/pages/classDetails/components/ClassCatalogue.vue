<script setup lang="ts">
/**
 * 课程目录（移植自用户端 `TJ_Project_Protal/src/pages/classDetails/components/ClassCatalogue.vue`）。
 *
 * 用户端是 PrimeVue Accordion（手风琴、默认展开第一章）；小程序端用 uview-pro 的
 * `u-collapse` + `u-collapse-item`：默认展开第一章用 `:open="index === 0"`（组件挂载后自己展开）。
 *
 * 保留：章的时长 / 小节序号与名称 / 试看角标 / 小节时长 / 点击播放的权限判断。
 * 砍掉（属于"只减少"）：小节左侧的视频与试题图标 —— 那两张是用户端的本地 svg 切图，没有移植。
 *
 * 时长口径沿用用户端修正后的写法（秒 → mm:ss）：用户端原来的
 * `(秒/60).toFixed(0) + '.' + 秒%60` 会把 65 秒显示成 "1.5"。
 */
import type { CourseCatalog } from '@/api/classDetails'
import type { Id } from '@/api/types'

import EmptyState from '@/components/EmptyState.vue'
import ListSkeleton from '@/components/ListSkeleton.vue'

const props = withDefaults(
  defineProps<{
    /** 章 + 节（后端 `CataVO[]`：type 1 章 / 2 节 / 3 测试，只有章才有 sections） */
    data?: CourseCatalog[]
    /** 课程 id（雪花号是字符串，原样透传给学习页） */
    id?: Id
    /** 是否已报名：决定非试看小节能不能直接播放 */
    isSignUp?: boolean
    /** 目录是否还在加载：加载中出骨架屏，加载完为空出空状态 */
    loading?: boolean
  }>(),
  {
    data: () => [],
    id: '',
    isSignUp: false,
    loading: false,
  },
)

/** 秒 → mm:ss */
function durationText(seconds?: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * 点击小节：非试看且未报名时只提示不跳转（提示文案与用户端一致）。
 * 能看的小节去学习页（`pages/learning/index?id=&sectionId=`），id 一律当字符串拼。
 */
function playHandle(item: CourseCatalog): void {
  if (!item.trailer && !props.isSignUp) {
    uni.showToast({ title: '该课程章节不支持试看， 请购买后播放', icon: 'none' })
    return
  }
  uni.navigateTo({
    url: `/pages/learning/index?id=${String(props.id)}&sectionId=${String(item.id)}`,
  })
}
</script>

<template>
  <view class="pt-10px">
    <ListSkeleton v-if="loading && data.length === 0" :count="3" />
    <EmptyState v-else-if="data.length === 0" desc="暂无课程目录～" />

    <u-collapse v-else :accordion="true">
      <u-collapse-item
        v-for="(item, index) in data"
        :key="String(item.id)"
        :name="String(item.id)"
        :open="index === 0"
      >
        <!-- 章标题：名称 + 本章总时长（title 插槽替换默认标题，右侧箭头由组件保留） -->
        <template #title>
          <view class="fx-al-ct fx-sb fx-1">
            <text class="ft-14 ft-wt-600">{{ item.name }}</text>
            <text class="mr-10px ft-12 ft-cl-des">{{ durationText(item.mediaDuration) }}</text>
          </view>
        </template>

        <view
          v-for="it in item.sections ?? []"
          :key="String(it.id)"
          class="fx-al-ct fx-sb divider-b pd-tp-10 pd-bt-10"
          @click="playHandle(it)"
        >
          <text class="min-w-0 fx-1 text-ellipsis-1 ft-14">{{ it.index }}、{{ it.name }}</text>

          <view class="fx-al-ct ft-12 ft-cl-des">
            <text
              v-if="it.trailer"
              class="mr-8px rounded-8px bg-danger-soft px-8px py-2px ft-12 text-danger"
            >
              试看
            </text>
            <text>{{ durationText(it.mediaDuration) }}</text>
          </view>
        </view>
      </u-collapse-item>
    </u-collapse>
  </view>
</template>
