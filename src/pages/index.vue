<script setup lang="ts">
import type { Category, CourseCard } from '@/api/course'
import { onPageScroll } from '@dcloudio/uni-app'

/**
 * 首页（学生端小程序）。
 *
 * 结构：自绘导航栏（含搜索入口） → 分类快捷入口 → 精品好课 → 新课推荐 → 底部安全区。
 *
 * 数据全部来自 `@/api/course`，**已经是真实请求**（打的是小程序自己的后端
 * `TJ_Project_Mp_Server`，不是 Java 网关）。课程与分类接口在后端是"可选登录"的，
 * 所以未登录也能出内容 —— 首页不会因为没登录而空白。
 */
import { computed, ref } from 'vue'
import {
  courseMeta,
  fetchBestCourses,
  fetchCategories,
  fetchNewCourses,
  formatPrice,
} from '@/api/course'

/* ------------------------------------------------------------------
   1. 导航栏滚动状态
   ------------------------------------------------------------------ */
/**
 * 滚动距离（px）。
 * 首页顶部是搜索入口，所以导航栏初始是**透明**的；滚下去之后必须变实色，
 * 否则标题会和内容糊在一起。这个值只用于切换一个布尔量，不做动画插值，
 * 避免在小程序里每帧 setData 造成掉帧。
 */
const scrollTop = ref(0)

/** 超过这个距离就把导航栏切成实色 */
const NAVBAR_SOLID_THRESHOLD = 40

const navbarSolid = computed(() => scrollTop.value > NAVBAR_SOLID_THRESHOLD)

/**
 * 页面滚动。
 *
 * 用 `@dcloudio/uni-app` 导出的组合式 `onPageScroll`，而不是 Options API 里那个同名钩子 ——
 * 组合式写法在 `<script setup>` 里可用、类型完整，也不需要为了一个回调
 * 额外开一个 `<script>` 块做桥接（那是早期 uni-app 的写法）。
 */
onPageScroll((event) => {
  scrollTop.value = Number(event.scrollTop) || 0
})

/* ------------------------------------------------------------------
   2. 分类快捷入口（取前 4 个，其余在课程列表页看全部）
   ------------------------------------------------------------------ */
/** 图标底色：与分类一一对应，纯色块占位，避免为占位引入图片资源 */
const CATEGORY_COLORS = ['#2080f7', '#27ba9b', '#e19a30', '#ff734f']

const categories = ref<Category[]>([])

const quickEntries = computed(() =>
  categories.value
    .slice(0, 4)
    .map((c, i) => ({ ...c, color: CATEGORY_COLORS[i % CATEGORY_COLORS.length]! })),
)

/* ------------------------------------------------------------------
   3. 课程数据
   ------------------------------------------------------------------ */
const bestCourses = ref<CourseCard[]>([])
const newCourses = ref<CourseCard[]>([])

/**
 * 并发拉首页三块数据。
 *
 * <p>用 `Promise.allSettled` 而不是 `all`：三块内容互相独立，
 * 让"推荐位挂了"连带把"分类入口"也清空是没道理的。
 * 失败的块保持空数组（页面显示空态），而不是整页报错。
 *
 * <p>请求层已经统一 toast 过错误了，这里只负责不让异常冒到 setup 外面
 * （setup 里未捕获的 rejection 在小程序端会打印一段很难看懂的错误）。
 */
async function loadHome(): Promise<void> {
  const [cats, best, fresh] = await Promise.allSettled([
    fetchCategories(),
    fetchBestCourses(),
    fetchNewCourses(),
  ])
  if (cats.status === 'fulfilled') {
    categories.value = cats.value
  }
  if (best.status === 'fulfilled') {
    bestCourses.value = best.value
  }
  if (fresh.status === 'fulfilled') {
    newCourses.value = fresh.value
  }
}

// 首页不依赖路由参数，setup 阶段直接发起（不需要 onLoad 那层间接）
void loadHome()

/* ------------------------------------------------------------------
   4. 跳转
   ------------------------------------------------------------------ */
function goSearch(): void {
  uni.navigateTo({ url: '/pages/search/index' })
}

/** 分类入口：跳到课程列表页并按分类过滤（id 是字符串，原样进 URL） */
function goCategory(categoryId: string): void {
  uni.navigateTo({ url: `/pages/course/list?categoryId=${categoryId}` })
}

/** 「更多」：不带分类，进全部课程 */
function goCourseList(): void {
  uni.navigateTo({ url: '/pages/course/list' })
}

function goCourse(id: string): void {
  uni.navigateTo({ url: `/pages/course/detail?id=${id}` })
}
</script>

<template>
  <view class="page">
    <!--
      导航栏：初始透明，滚动后变实色。
      组件内部已带高度占位，所以下面**不需要**再写 padding-top。
    -->
    <NavBar :transparent="!navbarSolid" title="天机学堂" :show-back="false" />

    <!--
      搜索入口：独立一行，而不是塞进导航栏的右侧插槽 ——
      微信小程序右上角胶囊是原生层、永远在最上层，右侧区域不可用。
    -->
    <view class="search-entry">
      <view class="search-entry__box" hover-class="search-entry__box--active" @click="goSearch">
        <view class="search-entry__icon" />
        <text class="search-entry__text">搜索课程</text>
      </view>
    </view>

    <!-- 分类快捷入口 -->
    <view class="section card">
      <view class="quick">
        <view
          v-for="item in quickEntries"
          :key="item.id"
          class="quick__item"
          hover-class="quick__item--active"
          @click="goCategory(item.id)"
        >
          <view class="quick__icon" :style="{ backgroundColor: item.color }" />
          <text class="quick__name">{{ item.name }}</text>
        </view>
      </view>
    </view>

    <!-- 精品好课 -->
    <view class="section">
      <view class="section__head">
        <text class="section__title">精品好课</text>
        <text class="section__more" @click="goCourseList">更多</text>
      </view>
      <view class="course-list">
        <view
          v-for="item in bestCourses"
          :key="item.id"
          class="course card"
          hover-class="course--active"
          @click="goCourse(item.id)"
        >
          <view class="course__cover" />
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
    </view>

    <!-- 新课推荐 -->
    <view class="section">
      <view class="section__head">
        <text class="section__title">新课推荐</text>
        <text class="section__more" @click="goCourseList">更多</text>
      </view>
      <view class="course-list">
        <view
          v-for="item in newCourses"
          :key="item.id"
          class="course card"
          hover-class="course--active"
          @click="goCourse(item.id)"
        >
          <view class="course__cover course__cover--new" />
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
    </view>

    <!--
      底部安全区：全面屏底部有 Home Indicator，
      不留白的话最后一张卡片会被遮住。`env()` 在小程序里同样生效。
    -->
    <view class="safe-bottom" />
  </view>
</template>

<style lang="scss" scoped>
/* 搜索入口：独立一行，避开右上角胶囊 */
.search-entry {
  padding: 0 24rpx 12rpx;
}

.search-entry__box {
  display: flex;
  align-items: center;
  height: 72rpx;
  padding: 0 24rpx;
  background-color: rgb(255 255 255 / 92%);
  border-radius: 36rpx;
  box-shadow: 0 2rpx 12rpx rgb(0 0 0 / 6%);

  &--active {
    background-color: #f2f3f5;
  }
}

/* 纯 CSS 放大镜：一个圆 + 一根斜线，省掉图标字体依赖（小程序里图标字体易首屏闪空） */
.search-entry__icon {
  position: relative;
  width: 26rpx;
  height: 26rpx;
  margin-right: 14rpx;
  border: 3rpx solid var(--color-text-3);
  border-radius: 50%;

  &::after {
    position: absolute;
    right: -10rpx;
    bottom: -6rpx;
    width: 12rpx;
    height: 3rpx;
    background-color: var(--color-text-3);
    content: '';
    transform: rotate(45deg);
  }
}

.search-entry__text {
  font-size: 26rpx;
  color: var(--color-text-3);
}

/* 区块通用间距 */
.section {
  margin: 24rpx;
}

.section__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 20rpx;
}

.section__title {
  font-size: 34rpx;
  font-weight: 600;
  color: var(--color-text);
}

.section__more {
  font-size: 24rpx;
  color: var(--color-text-3);
}

/* 分类快捷入口 */
.quick {
  display: flex;
  padding: 32rpx 0;
}

.quick__item {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;

  &--active {
    opacity: 0.7;
  }
}

.quick__icon {
  width: 88rpx;
  height: 88rpx;
  margin-bottom: 12rpx;
  border-radius: 24rpx;
}

.quick__name {
  font-size: 24rpx;
  color: var(--color-text-2);
}

/* 课程卡片：封面在左、信息在右的横向布局，比大图卡更省首屏高度 */
.course-list {
  display: flex;
  flex-direction: column;
  gap: 20rpx;
}

.course {
  display: flex;
  padding: 20rpx;

  &--active {
    background-color: var(--color-surface-2);
  }
}

.course__cover {
  flex-shrink: 0;
  width: 200rpx;
  height: 120rpx;
  margin-right: 20rpx;
  background-color: #e8f0fe;
  border-radius: 12rpx;

  /* 新课用暖橙浅底区分，与"精品好课"形成视觉节奏 */
  &--new {
    background-color: #ffece5;
  }
}

.course__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
  /* 不加 min-width，内部文字的截断在小程序里不生效 */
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

.safe-bottom {
  height: calc(40rpx + env(safe-area-inset-bottom));
}
</style>
