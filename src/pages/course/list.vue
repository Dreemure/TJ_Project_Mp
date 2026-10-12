<script setup lang="ts">
import type { CourseCard } from '@/api/course'
import { onLoad, onReachBottom } from '@dcloudio/uni-app'

/**
 * 课程列表页。
 *
 * 结构：分类横向滚动标签 → 排序栏 → 课程卡片列表 → 上拉加载更多。
 *
 * <h3>为什么用「上拉加载」而不是一次返回全部</h3>
 * 真实接口是分页的（`pageNo` / `pageSize`），页面结构必须按分页来做，
 * 否则接接口时整页要重写。占位数据只有 6 条，所以这里用**每页 4 条**模拟翻页 ——
 * 这样"加载更多"和"没有更多了"两个状态现在就能看到效果。
 */
import { computed, ref } from 'vue'
import {

  coverColor,
  fetchCategories,
  fetchCourseList,
  formatPrice,
} from '@/api/course'

/** 每页条数（占位数据少，取小值以便看到翻页效果） */
const PAGE_SIZE = 4

const categories = fetchCategories()

/** 当前选中的分类 id；null 表示「全部」 */
const activeCategory = ref<number | null>(null)

type SortKey = 'default' | 'new' | 'hot'

const SORTS: { key: SortKey, label: string }[] = [
  { key: 'default', label: '综合' },
  { key: 'new', label: '最新' },
  { key: 'hot', label: '最热' },
]

const activeSort = ref<SortKey>('default')

/** 已加载的页码（1 起） */
const page = ref(1)

/** 全量结果（分类+排序变化时重算），分页只是从中切片 */
const all = computed<CourseCard[]>(() =>
  fetchCourseList({
    categoryId: activeCategory.value ?? undefined,
    sort: activeSort.value,
  }),
)

const visible = computed<CourseCard[]>(() => all.value.slice(0, page.value * PAGE_SIZE))

/** 是否还有下一页 */
const hasMore = computed<boolean>(() => visible.value.length < all.value.length)

/** 加载态：真实场景由请求驱动，这里用一个短延迟让"加载中"能被看到 */
const loading = ref(false)

onLoad((options) => {
  // 支持从首页分类入口带参进来：/pages/course/list?categoryId=2
  const raw = Number(options?.categoryId)
  if (Number.isFinite(raw) && raw > 0)
    activeCategory.value = raw
})

/** 上拉触底加载下一页 */
onReachBottom(() => {
  if (!hasMore.value || loading.value)
    return
  loading.value = true
  // 模拟网络延迟；接真实接口后换成 await request(...)
  setTimeout(() => {
    page.value += 1
    loading.value = false
  }, 300)
})

function selectCategory(id: number | null): void {
  if (activeCategory.value === id)
    return
  activeCategory.value = id
  page.value = 1
}

function selectSort(key: SortKey): void {
  if (activeSort.value === key)
    return
  activeSort.value = key
  page.value = 1
}

function goCourse(id: number): void {
  uni.navigateTo({ url: `/pages/course/detail?id=${id}` })
}

function goBack(): void {
  const pages = getCurrentPages()
  if (pages.length > 1)
    uni.navigateBack()
  else uni.reLaunch({ url: '/pages/index' })
}
</script>

<template>
  <view class="page">
    <NavBar title="全部课程" :show-back="true" @back="goBack" />

    <!-- 分类：横向滚动，避免分类多了换行 -->
    <scroll-view class="cats" scroll-x :show-scrollbar="false">
      <view class="cats__inner">
        <view
          class="cat"
          :class="{ 'cat--active': activeCategory === null }"
          @click="selectCategory(null)"
        >
          全部
        </view>
        <view
          v-for="c in categories"
          :key="c.id"
          class="cat"
          :class="{ 'cat--active': activeCategory === c.id }"
          @click="selectCategory(c.id)"
        >
          {{ c.name }}
        </view>
      </view>
    </scroll-view>

    <!-- 排序栏 -->
    <view class="sorts">
      <view
        v-for="s in SORTS"
        :key="s.key"
        class="sort"
        :class="{ 'sort--active': activeSort === s.key }"
        @click="selectSort(s.key)"
      >
        {{ s.label }}
      </view>
      <text class="sorts__count">共 {{ all.length }} 门</text>
    </view>

    <!-- 列表 -->
    <view class="list">
      <view
        v-for="item in visible"
        :key="item.id"
        class="course card"
        hover-class="course--active"
        @click="goCourse(item.id)"
      >
        <view class="course__cover" :style="{ backgroundColor: coverColor(item.id) }" />
        <view class="course__body">
          <text class="course__name">{{ item.name }}</text>
          <view class="course__meta">
            <text class="course__sub">{{ item.teacher }}</text>
            <text class="course__sub">{{ item.sold }} 人在学</text>
          </view>
          <text class="course__price" :class="item.price === 0 ? 'course__price--free' : ''">
            {{ formatPrice(item.price) }}
          </text>
        </view>
      </view>
    </view>

    <!-- 加载态 / 到底提示。空结果也要有明确文案，不能只留白 -->
    <view class="foot">
      <text v-if="loading" class="foot__text">加载中…</text>
      <text v-else-if="!all.length" class="foot__text">该分类下暂无课程</text>
      <text v-else-if="hasMore" class="foot__text">上拉加载更多</text>
      <text v-else class="foot__text">没有更多了</text>
    </view>

    <view class="safe-bottom" />
  </view>
</template>

<style lang="scss" scoped>
/* ---- 分类标签 ---- */
.cats {
  width: 100%;
  white-space: nowrap;
  background-color: var(--color-surface);
  border-bottom: 1rpx solid var(--color-border);
}

.cats__inner {
  display: inline-flex;
  padding: 20rpx 24rpx;
}

.cat {
  flex-shrink: 0;
  padding: 10rpx 28rpx;
  margin-right: 16rpx;
  font-size: 26rpx;
  color: var(--color-text-2);
  background-color: var(--color-surface-2);
  border-radius: 28rpx;

  &--active {
    color: #fff;
    background-color: var(--color-main);
  }
}

/* ---- 排序栏 ---- */
.sorts {
  display: flex;
  align-items: center;
  padding: 20rpx 24rpx;
}

.sort {
  margin-right: 36rpx;
  font-size: 28rpx;
  color: var(--color-text-2);

  &--active {
    font-weight: 600;
    color: var(--color-main);
  }
}

.sorts__count {
  margin-left: auto;
  font-size: 24rpx;
  color: var(--color-text-3);
}

/* ---- 列表 ---- */
.list {
  padding: 0 24rpx;
}

.course {
  display: flex;
  padding: 20rpx;
  margin-bottom: 20rpx;

  &--active {
    background-color: var(--color-surface-2);
  }
}

.course__cover {
  flex-shrink: 0;
  width: 200rpx;
  height: 120rpx;
  margin-right: 20rpx;
  border-radius: 12rpx;
}

.course__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
}

.course__name {
  display: -webkit-box;
  overflow: hidden;
  font-size: 28rpx;
  line-height: 1.4;
  color: var(--color-text);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.course__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8rpx;
}

.course__sub {
  font-size: 22rpx;
  color: var(--color-text-3);
}

.course__price {
  margin-top: 8rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: var(--color-accent);

  &--free {
    color: var(--color-success);
  }
}

/* ---- 底部状态 ---- */
.foot {
  display: flex;
  justify-content: center;
  padding: 32rpx 0;
}

.foot__text {
  font-size: 24rpx;
  color: var(--color-text-3);
}

.safe-bottom {
  height: calc(40rpx + env(safe-area-inset-bottom));
}
</style>
