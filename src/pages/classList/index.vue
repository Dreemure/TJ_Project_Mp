<script setup lang="ts">
import type { CourseVO } from '@/api/class'
import type { CategoryNode, Id } from '@/api/types'

import { onLoad } from '@dcloudio/uni-app'
/**
 * 课程列表（tab 页，移植自用户端 `TJ_Project_Protal/src/pages/classList/index.vue`，功能做减法）。
 *
 * 用户端那一页是「分类侧栏 + 轮播 + 直播公开课 / 新课推荐 / 精品好课」的纯展示页；
 * 小程序端把首页已经承担的三个推荐位砍掉，只留「分类 tab + 课程列表」，
 * 列表改用 z-paging（下拉刷新 + 触底加载），替代用户端的页码按钮。
 *
 * 列表数据走 `classSeach`（后端 `GET /search/v2/courses/portal`，分页参数 pageNo / pageSize）：
 * 分类 tab 传 `categoryIdLv1`，与用户端分类面板跳搜索页时的 query 口径完全一致。
 */
import { ref } from 'vue'
import { classSeach, getClassCategorys } from '@/api/class'

import CourseCard from '@/components/CourseCard.vue'
import EmptyState from '@/components/EmptyState.vue'

definePage({
  style: {
    navigationBarTitleText: '课程',
  },
})

/** 每页条数：z-paging 的 @query 会按这个值给 pageSize，与后端口径必须一致 */
const PAGE_SIZE = 10

/** z-paging 绑定的列表数据 */
const list = ref<CourseVO[]>([])
/** z-paging 实例：用来调用 complete / reload */
const paging = ref<ZPagingRef<CourseVO> | null>(null)

/** tab 项：第一项固定「全部」，其余是一级分类（与用户端分类列表同源） */
const tabs = ref<{ name: string }[]>([{ name: '全部' }])
/** 一级分类树 */
const categorys = ref<CategoryNode[]>([])
/** 当前选中的 tab 下标（u-tabs 用下标定位） */
const activeIndex = ref(0)
/** 当前筛选的一级分类 id；undefined 表示「全部」（空值不传，后端按字符串解析会报错） */
const categoryIdLv1 = ref<Id | undefined>(undefined)

/** 分类 tab：拿不到分类时只剩「全部」，页面照常可用 */
async function loadCategorys(): Promise<void> {
  try {
    const res = await getClassCategorys()
    categorys.value = res?.data ?? []
  }
  catch {
    // 错误提示由 request 拦截器统一 toast，这里只保证不白屏
    categorys.value = []
  }
  finally {
    tabs.value = [{ name: '全部' }, ...categorys.value.map(item => ({ name: item.name }))]
  }
}

/**
 * 切换分类 tab：改查询条件后让 z-paging 回到第一页重新请求。
 *
 * 下标 0 是「全部」，其余按分类顺序取 id —— id 可能是雪花号字符串，原样透传（不能 Number）。
 */
function onTabChange(index: number): void {
  activeIndex.value = index
  categoryIdLv1.value = index === 0 ? undefined : categorys.value[index - 1]?.id
  paging.value?.reload()
}

/**
 * z-paging 的查询回调：pageNo / pageSize 由组件算好，直接交给后端。
 *
 * 成功时 complete(data)：返回条数少于 pageSize 时 z-paging 自动判定「没有更多」；
 * 失败时 complete(false)：由 z-paging 展示「加载失败，点击重试」，页面不白屏。
 */
async function queryList(pageNo: number, pageSize: number): Promise<void> {
  try {
    const res = await classSeach({ pageNo, pageSize, categoryIdLv1: categoryIdLv1.value })
    paging.value?.complete(res?.data?.list ?? [])
  }
  catch {
    paging.value?.complete(false)
  }
}

onLoad(() => {
  void loadCategorys()
})
</script>

<template>
  <z-paging ref="paging" v-model="list" :default-page-size="PAGE_SIZE" @query="queryList">
    <!-- 分类 tab 放在 top 插槽：列表滚动时它固定在顶部（不跟着滚走） -->
    <template #top>
      <view class="bg-white pd-bt-10">
        <u-tabs :list="tabs" :current="activeIndex" @change="onTabChange" />
      </view>
    </template>

    <view class="pd-lr-10 pd-tp-10">
      <CourseCard v-for="item in list" :key="String(item.id)" class="marg-bt-10" :data="item" />
    </view>

    <!-- 空状态：请求失败与「确实没有课程」分开提示（isLoadFailed 由 z-paging 透传） -->
    <template #empty="{ isLoadFailed }">
      <EmptyState :desc="isLoadFailed ? '课程加载失败，请下拉重试～' : '暂无课程～'" />
    </template>
  </z-paging>
</template>
