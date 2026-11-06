<script setup lang="ts">
import type { Category, CourseCard } from '@/api/course'
import { onLoad, onPullDownRefresh, onReachBottom } from '@dcloudio/uni-app'

/**
 * 课程列表页。
 *
 * 结构：分类横向滚动标签 → 排序栏 → 课程卡片列表 → 上拉加载更多 / 下拉刷新。
 *
 * <h3>分页是"真分页"而不是"一次取回再切片"</h3>
 * 之前是 `all.slice(0, page * size)` —— 数据全在内存里，看不出分页交互的真实问题
 * （比如"加载中"与"没有更多"的边界、翻页时列表跳动）。
 * 现在走 {@link fetchCoursePage}，参数与后端分页接口一致
 * （`pageNo` / `pageSize` / `total` / `hasMore`），且 `hasMore` 由
 * `pageNo * pageSize < total` 算出 —— 不依赖后端可能缺失的 `pages` 字段
 * （详见 `api/types.ts` 里那条注释）。
 *
 * <h3>三个必须处理的边界</h3>
 * <ol>
 *   <li><b>并发加载</b>：上拉可能连续触发，用 `loading` 挡住，
 *       否则会重复请求同一页并把数据插两遍；</li>
 *   <li><b>切换分类/排序时必须清空已有列表</b>：只重置页码不清空，
 *       旧数据会与新数据混在一起；</li>
 *   <li><b>列表不满一屏时 `onReachBottom` 也会触发</b>：`hasMore` 为 false 必须直接返回，
 *       否则会在"没有更多"之后继续请求。</li>
 * </ol>
 *
 * <h3>⚠️ 分类 id 是字符串，不要 Number()</h3>
 * 雪花 id 转数字会丢精度 → 后端按一个不存在的分类查，**不报错**，只是列表为空。
 * 路由参数也一样（`?categoryId=1001` 拿到的就是字符串 `'1001'`）。
 */
import { ref } from 'vue'
import {
  courseMeta,
  coverColor,
  fetchCategories,
  fetchCoursePage,
  formatPrice,
} from '@/api/course'
import SkeletonCourseCard from '@/components/SkeletonCourseCard.vue'

/** 每页条数。后端上限 50，10 条一页在真机上滚动手感合适 */
const PAGE_SIZE = 10

/**
 * 页面级配置。
 *
 * ⚠️ `enablePullDownRefresh` 是**页面级**开关，只写 `onPullDownRefresh` 回调
 * 是不生效的 —— 页面里看不到下拉圈，而且**不会报错**（这类"静默不生效"最难查）。
 * 用 `definePage` 宏声明而不是写进 `pages.config.ts`：配置跟着页面走，不会散落两处。
 */
definePage({
  style: {
    enablePullDownRefresh: true,
    backgroundColorContent: '#f5f6f8',
  },
})

/** 一级分类（后端返回全部级层，这里固定只取 level=1，见 api/course.ts 的注释） */
const categories = ref<Category[]>([])

/** 当前选中的分类 id；null 表示「全部」 */
const activeCategory = ref<string | null>(null)

type SortKey = 'default' | 'new' | 'hot'

const SORTS: { key: SortKey, label: string }[] = [
  { key: 'default', label: '综合' },
  { key: 'new', label: '最新' },
  { key: 'hot', label: '最热' },
]

const activeSort = ref<SortKey>('default')

/** 已加载的课程（累加） */
const courses = ref<CourseCard[]>([])

/** 当前已加载到第几页（1 起） */
const pageNo = ref(0)

/** 总条数（后端返回，用于"共 N 门"与判断到底） */
const total = ref(0)

/** 是否还有下一页 */
const hasMore = ref(true)

/** 加载中：串行化请求，避免上拉连续触发时重复加载同一页 */
const loading = ref(false)

/** 取一页并追加（reset=true 时替换） */
async function loadPage(options: { reset?: boolean } = {}): Promise<void> {
  if (loading.value) {
    return
  }
  // 没有更多时直接返回 —— 列表不满一屏也会触发 onReachBottom，这里必须挡住
  if (!options.reset && !hasMore.value) {
    return
  }

  loading.value = true
  try {
    const nextPage = options.reset ? 1 : pageNo.value + 1
    const page = await fetchCoursePage({
      categoryId: activeCategory.value ?? undefined,
      sort: activeSort.value,
      pageNo: nextPage,
      pageSize: PAGE_SIZE,
    })

    pageNo.value = page.pageNo
    total.value = page.total
    hasMore.value = page.hasMore
    courses.value = options.reset ? page.list : [...courses.value, ...page.list]
  }
  catch {
    // 失败时不要把 hasMore 置 false —— 否则用户再上拉也不会重试
    uni.showToast({ title: '加载失败，请下拉重试', icon: 'none' })
  }
  finally {
    loading.value = false
  }
}

/** 重新加载（分类/排序变化、下拉刷新都用它） */
async function reload(): Promise<void> {
  // 必须先清空：只重置页码的话旧数据会和新数据混在一起
  courses.value = []
  pageNo.value = 0
  hasMore.value = true
  await loadPage({ reset: true })
}

onLoad((options) => {
  // 支持从首页分类入口带参进来：/pages/course/list?categoryId=1001
  // ⚠️ URL 参数是字符串，而后端要的 categoryId 本来就是字符串 —— 原样用，
  // 千万不要像以前那样 Number()（雪花 id 一转就丢精度，表现为"该分类下暂无课程"）
  const categoryId = options?.categoryId
  if (categoryId) {
    activeCategory.value = String(categoryId)
  }

  // 分类与第一页并发拉：分类栏慢一点不影响列表先出来
  void fetchCategories()
    .then((list) => {
      categories.value = list
    })
    .catch(() => {
      // 分类拉不到不影响浏览列表（请求层已提示），此时只剩「全部」一个标签
      categories.value = []
    })
  void reload()
})

/** 上拉触底：加载下一页 */
onReachBottom(() => {
  void loadPage()
})

/** 下拉刷新：整页重置 */
onPullDownRefresh(async () => {
  await reload()
  // 必须手动结束，否则下拉圈会一直转（小程序不会自动关）
  uni.stopPullDownRefresh()
})

function selectCategory(id: string | null): void {
  if (activeCategory.value === id) {
    return
  }
  activeCategory.value = id
  void reload()
}

function selectSort(key: SortKey): void {
  if (activeSort.value === key) {
    return
  }
  activeSort.value = key
  void reload()
}

function goCourse(id: string): void {
  uni.navigateTo({ url: `/pages/course/detail?id=${id}` })
}

function goBack(): void {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
  }
  else {
    uni.reLaunch({ url: '/pages/index' })
  }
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
      <text class="sorts__count">共 {{ total }} 门</text>
    </view>

    <!-- 首次加载用骨架；翻页时保留已有课程，只在底部显示进度。 -->
    <view v-if="loading && courses.length === 0" class="list">
      <SkeletonCourseCard v-for="row in 6" :key="row" />
    </view>

    <!-- 列表 -->
    <view v-else-if="courses.length" class="list">
      <view
        v-for="item in courses"
        :key="item.id"
        class="course card"
        hover-class="course--active"
        @click="goCourse(item.id)"
      >
        <view class="course__cover" :style="{ backgroundColor: coverColor(item.id) }" />
        <view class="course__body">
          <text class="course__name">{{ item.name }}</text>
          <view class="course__meta">
            <text class="course__sub">{{ courseMeta(item) }}</text>
          </view>
          <text class="course__price" :class="item.price === 0 ? 'course__price--free' : ''">
            {{ formatPrice(item.price) }}
          </text>
        </view>
      </view>
    </view>

    <!--
      底部三态要分清。首次加载不能显示"已经到底" ——
      那会让用户以为真的没课。
    -->
    <view class="foot">
      <view v-if="loading && courses.length" class="foot__loading">
        <view class="foot__spinner" />
        <text class="foot__text">加载中…</text>
      </view>
      <text v-else-if="!loading && !courses.length" class="foot__text">该分类下暂无课程</text>
      <text v-else-if="hasMore" class="foot__text">上拉加载更多</text>
      <text v-else class="foot__text">已经到底啦，共 {{ total }} 门课程</text>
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

.foot__loading {
  display: flex;
  align-items: center;
}

.foot__text {
  font-size: 24rpx;
  color: var(--color-text-3);
}

/* 纯 CSS 转圈：一个缺口圆环，避免为 loading 引图片或组件 */
.foot__spinner {
  width: 26rpx;
  height: 26rpx;
  margin-right: 12rpx;
  border: 4rpx solid var(--color-border);
  border-top-color: var(--color-main);
  border-radius: 50%;
  animation: foot-spin 0.8s linear infinite;
}

@keyframes foot-spin {
  to {
    transform: rotate(360deg);
  }
}

.safe-bottom {
  height: calc(40rpx + env(safe-area-inset-bottom));
}
</style>
