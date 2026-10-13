<script setup lang="ts">
import type { CourseCard } from '@/api/course'

/**
 * 搜索页。
 *
 * 结构：搜索输入框（吸顶） → 热门搜索（未搜索时）/ 结果列表（搜索后） → 空态。
 *
 * <h3>交互设计上的两个取舍</h3>
 * 1. **自动聚焦**：进入页面就聚焦输入框并弹键盘 —— 这是从首页搜索入口进来的用户预期，
 *    省一次点击。用 `focus` 属性而不是手动调 API。
 * 2. **搜索历史存本地**：用 `uni.getStorageSync` 存最近 10 条。
 *    不存服务端是因为它是纯客户端偏好，存服务端反而要处理多端同步与隐私问题。
 *
 * <h3>现在走真实接口</h3>
 * 关键词搜索打的是 `GET /api/search/courses?key=…`（后端用 `course.name LIKE %key%`，
 * 不是全文检索；`%`/`_` 已被后端转义成字面量）。热门词打 `GET /api/search/hot`。
 * 两个接口都**不需要登录**，所以未登录也能搜索 —— 这一点很重要，
 * "搜一下看看"是小程序里最常见的首次行为，强制登录会直接流失用户。
 */
import { ref } from 'vue'
import { courseMeta, coverColor, fetchCourseList, fetchTrending, formatPrice } from '@/api/course'

/** 当前输入的关键词（双向绑定输入框） */
const keyword = ref('')

/** 已提交搜索的关键词；为空表示还处于"未搜索"状态，显示热门搜索 */
const submitted = ref('')

/** 搜索结果。真实接口是异步的，所以从 computed 改成 ref + 显式赋值 */
const results = ref<CourseCard[]>([])

/** 搜索中：用于区分"还没搜完"与"真的没结果"（否则会先闪一下空态） */
const searching = ref(false)

/** 热门搜索词（后端返回的是纯词数组；Redis 挂了会返回内置兜底词） */
const trending = ref<string[]>([])

void fetchTrending()
  .then((list) => {
    trending.value = list
  })
  .catch(() => {
    // 热门词拉不到不算错误（请求层已提示过一次），页面退化成分组为空
    trending.value = []
  })

/** 搜索历史（本地） */
const HISTORY_KEY = 'searchHistory'
const HISTORY_MAX = 10

const history = ref<string[]>(loadHistory())

function loadHistory(): string[] {
  try {
    const raw = uni.getStorageSync(HISTORY_KEY)
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
  }
  catch {
    // 存储读失败不应该让页面挂掉，退化成空历史
    return []
  }
}

function saveHistory(list: string[]): void {
  history.value = list
  try {
    uni.setStorageSync(HISTORY_KEY, list)
  }
  catch {
    // 写失败就只在内存里保留，不影响本次使用
  }
}

/** 提交搜索：写历史 + 打接口 */
async function doSearch(word?: string): Promise<void> {
  const w = (word ?? keyword.value).trim()
  if (!w) {
    uni.showToast({ title: '请输入搜索内容', icon: 'none' })
    return
  }
  /**
   * ⚠️ 后端对 `key` 的限制是 **1~32 字符**，超了直接 400。
   * 不在前端拦的话，用户会看到一句"参数校验失败：Expected string length less or equal to 32"
   * —— 那是给开发者看的，不是给用户看的。这里提前挡住并说人话。
   * （不做静默截断：把用户输入的关键词偷偷改掉，比报错更糟。）
   */
  if (w.length > 32) {
    uni.showToast({ title: '关键词最多 32 个字', icon: 'none' })
    return
  }
  keyword.value = w
  submitted.value = w
  // 置顶去重，保持"最近搜的在前"
  saveHistory([w, ...history.value.filter(h => h !== w)].slice(0, HISTORY_MAX))

  searching.value = true
  try {
    results.value = await fetchCourseList({ keyword: w })
  }
  catch {
    // 请求层已经 toast 过原因，这里只需清空，让页面落到空态而不是留着上一次的结果
    results.value = []
  }
  finally {
    searching.value = false
  }
}

/** 清空输入，回到"未搜索"状态 */
function clearInput(): void {
  keyword.value = ''
  submitted.value = ''
  results.value = []
}

function clearHistory(): void {
  uni.showModal({
    title: '提示',
    content: '确定清空搜索历史吗？',
    success: (res) => {
      if (res.confirm)
        saveHistory([])
    },
  })
}

/** 课程 id 是雪花字符串，拼 URL 时原样带上（不要 Number） */
function goCourse(id: string): void {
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
    <NavBar :show-back="true" :transparent="false" @back="goBack">
      <template #title>
        <!-- 搜索框放在标题位（居中），左右留白由 NavBar 的 SIDE_RESERVE 保证不撞胶囊 -->
        <view class="searchbar">
          <view class="searchbar__icon" />
          <input
            v-model="keyword"
            class="searchbar__input"
            type="text"
            placeholder="搜索课程"
            placeholder-class="searchbar__ph"
            confirm-type="search"
            :focus="true"
            @confirm="doSearch()"
          >
          <view v-if="keyword" class="searchbar__clear" @click="clearInput" />
        </view>
      </template>
      <template #right>
        <text class="navbar-action" @click="doSearch()">搜索</text>
      </template>
    </NavBar>

    <!-- ============ 未搜索：热门搜索 + 历史 ============ -->
    <template v-if="!submitted">
      <view v-if="history.length" class="block">
        <view class="block__head">
          <text class="block__title">搜索历史</text>
          <text class="block__action" @click="clearHistory">清空</text>
        </view>
        <view class="tags">
          <view
            v-for="h in history"
            :key="h"
            class="tag"
            hover-class="tag--active"
            @click="doSearch(h)"
          >
            {{ h }}
          </view>
        </view>
      </view>

      <view class="block">
        <view class="block__head">
          <text class="block__title">热门搜索</text>
        </view>
        <view class="tags">
          <view
            v-for="(t, i) in trending"
            :key="t"
            class="tag"
            hover-class="tag--active"
            @click="doSearch(t)"
          >
            <!--
              前三名用暖橙序号，形成热度暗示。
              ⚠️ 去掉了原来的「热 / 新」角标：后端的热词接口只返回**词本身**
              （`{ list: ["Java", "前端"] }`），没有"是否热门/是否新上榜"这种标记，
              热度分值也只在 `withScore=true` 时才有。编一份出来不如不做。
            -->
            <text class="tag__rank" :class="{ 'tag__rank--top': i < 3 }">{{ i + 1 }}</text>
            <text>{{ t }}</text>
          </view>
        </view>
      </view>
    </template>

    <!-- ============ 已搜索：结果列表 ============ -->
    <template v-else>
      <view v-if="results.length" class="result">
        <view class="result__count">
          找到 <text class="result__num">{{ results.length }}</text> 门课程
        </view>
        <view
          v-for="item in results"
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
            <text
              class="course__price"
              :class="item.price === 0 ? 'course__price--free' : ''"
            >
              {{ formatPrice(item.price) }}
            </text>
          </view>
        </view>
      </view>

      <!-- 搜索中：不给"没有找到"的结论，那是搜索结果出来之后才成立的 -->
      <view v-else-if="searching" class="empty">
        <text class="empty__title">搜索中…</text>
      </view>

      <!-- 空态：明确给出"换个词试试"，而不是只显示空白 -->
      <view v-else class="empty">
        <view class="empty__icon" />
        <text class="empty__title">没有找到「{{ submitted }}」相关课程</text>
        <text class="empty__desc">换个关键词试试，或看看热门搜索</text>
        <view class="empty__btn" hover-class="empty__btn--active" @click="clearInput">
          返回热门搜索
        </view>
      </view>
    </template>

    <view class="safe-bottom" />
  </view>
</template>

<style lang="scss" scoped>
/* ---- 导航栏内的搜索框 ---- */
.searchbar {
  display: flex;
  align-items: center;
  height: 64rpx;
  padding: 0 20rpx;
  background-color: var(--color-surface-2);
  border-radius: 32rpx;
  /* 标题区默认 pointer-events:none（防遮挡两侧按钮），这里要恢复可点 */
  pointer-events: auto;
}

/* 纯 CSS 放大镜，与首页搜索入口同一手法 */
.searchbar__icon {
  position: relative;
  flex-shrink: 0;
  width: 24rpx;
  height: 24rpx;
  margin-right: 12rpx;
  border: 3rpx solid var(--color-text-3);
  border-radius: 50%;

  &::after {
    position: absolute;
    right: -8rpx;
    bottom: -5rpx;
    width: 10rpx;
    height: 3rpx;
    background-color: var(--color-text-3);
    content: '';
    transform: rotate(45deg);
  }
}

.searchbar__input {
  flex: 1;
  min-width: 0;
  height: 64rpx;
  font-size: 28rpx;
  color: var(--color-text);
}

.searchbar__ph {
  color: var(--color-text-3);
}

/* 清除按钮：一个圆 + 两条交叉线 */
.searchbar__clear {
  position: relative;
  flex-shrink: 0;
  width: 32rpx;
  height: 32rpx;
  background-color: var(--color-text-4);
  border-radius: 50%;

  &::before,
  &::after {
    position: absolute;
    top: 15rpx;
    left: 8rpx;
    width: 16rpx;
    height: 2rpx;
    background-color: #fff;
    content: '';
  }

  &::before {
    transform: rotate(45deg);
  }

  &::after {
    transform: rotate(-45deg);
  }
}

.navbar-action {
  font-size: 28rpx;
  color: var(--color-main);
  pointer-events: auto;
}

/* ---- 区块 ---- */
.block {
  padding: 32rpx 24rpx 8rpx;
}

.block__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20rpx;
}

.block__title {
  font-size: 30rpx;
  font-weight: 600;
  color: var(--color-text);
}

.block__action {
  font-size: 26rpx;
  color: var(--color-text-3);
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 20rpx;
}

.tag {
  display: flex;
  align-items: center;
  padding: 14rpx 24rpx;
  background-color: var(--color-surface);
  border-radius: 32rpx;

  &--active {
    background-color: var(--color-surface-2);
  }
}

.tag__rank {
  margin-right: 10rpx;
  font-size: 24rpx;
  font-weight: 600;
  color: var(--color-text-4);

  &--top {
    color: var(--color-accent);
  }
}

/* ---- 结果列表（与首页的课程卡同一套视觉） ---- */
.result {
  padding: 24rpx;
}

.result__count {
  margin-bottom: 20rpx;
  font-size: 26rpx;
  color: var(--color-text-3);
}

.result__num {
  font-weight: 600;
  color: var(--color-accent);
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

/* ---- 空态 ---- */
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 140rpx 60rpx;
}

/* 空态图标：纯 CSS 画的"放大镜 + 斜杠"，不引图片 */
.empty__icon {
  position: relative;
  width: 120rpx;
  height: 120rpx;
  margin-bottom: 32rpx;
  border: 6rpx solid var(--color-text-4);
  border-radius: 50%;

  &::before {
    position: absolute;
    right: -26rpx;
    bottom: -14rpx;
    width: 48rpx;
    height: 6rpx;
    background-color: var(--color-text-4);
    content: '';
    transform: rotate(45deg);
  }
}

.empty__title {
  font-size: 30rpx;
  color: var(--color-text);
}

.empty__desc {
  margin-top: 12rpx;
  font-size: 26rpx;
  color: var(--color-text-3);
}

.empty__btn {
  margin-top: 40rpx;
  padding: 16rpx 48rpx;
  font-size: 28rpx;
  color: #fff;
  background-color: var(--color-main);
  border-radius: 40rpx;

  &--active {
    opacity: 0.85;
  }
}

.safe-bottom {
  height: calc(40rpx + env(safe-area-inset-bottom));
}
</style>
