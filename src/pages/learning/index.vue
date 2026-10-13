<script setup lang="ts">
import type { LearningItem } from '@/api/learning'

/**
 * 学习中心（我的课程）。
 *
 * 结构：页签（在学 / 已学完）→ 课程卡（带进度条）→ 空态。
 *
 * <h3>为什么把"已学完"单独一个页签</h3>
 * 在学的课要突出"继续学习"这个动作，已学完的课没有这个动作可做（只能复习）。
 * 混在一个列表里会让两种卡片承载不同的操作，用户每次都要先分辨。
 */
import { computed, ref } from 'vue'
import { coverColor, formatPrice } from '@/api/course'
import { fetchMyLearning } from '@/api/learning'
import { fromNow } from '@/utils/datetime'

const TABS = [
  { key: 'learning', label: '在学' },
  { key: 'finished', label: '已学完' },
] as const

type TabKey = (typeof TABS)[number]['key']

const activeTab = ref<TabKey>('learning')

const overview = fetchMyLearning()

const list = computed<LearningItem[]>(() => overview[activeTab.value])

/** 学习进度百分比（0~100，取整） */
function progressPercent(item: LearningItem): number {
  if (!item.totalSections) {
    return 0
  }
  return Math.min(100, Math.round((item.learnedSections / item.totalSections) * 100))
}

function goCourse(id: number): void {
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

/** 去首页找课 —— 空态要给出口，不能只显示"暂无" */
function goFindCourse(): void {
  uni.reLaunch({ url: '/pages/index' })
}
</script>

<template>
  <view class="page">
    <NavBar title="我的学习" :show-back="true" @back="goBack" />

    <!-- 页签 -->
    <view class="tabs">
      <view
        v-for="t in TABS"
        :key="t.key"
        class="tab"
        :class="{ 'tab--active': activeTab === t.key }"
        @click="activeTab = t.key"
      >
        <text class="tab__label">{{ t.label }}</text>
        <text class="tab__count">{{ overview[t.key].length }}</text>
        <view v-if="activeTab === t.key" class="tab__bar" />
      </view>
    </view>

    <!-- 列表 -->
    <view v-if="list.length" class="list">
      <view
        v-for="item in list"
        :key="item.id"
        class="item card"
        hover-class="item--active"
        @click="goCourse(item.id)"
      >
        <view class="item__cover" :style="{ backgroundColor: coverColor(item.id) }" />
        <view class="item__body">
          <text class="item__name">{{ item.name }}</text>
          <text class="item__sub">{{ item.teacher }} · {{ formatPrice(item.price) }}</text>

          <!-- 进度条：已学完的不显示"还剩多少"，只显示已完成 -->
          <view class="progress">
            <view class="progress__track">
              <view class="progress__fill" :style="{ width: `${progressPercent(item)}%` }" />
            </view>
            <text class="progress__text">
              {{ item.learnedSections }}/{{ item.totalSections }} 节 ·
              {{ item.lastLearnTime ? fromNow(item.lastLearnTime) : '未开始' }}
            </text>
          </view>
        </view>
      </view>
    </view>

    <!-- 空态 -->
    <view v-else class="empty">
      <view class="empty__icon" />
      <text class="empty__title">
        {{ activeTab === 'learning' ? '还没有在学的课程' : '还没有学完的课程' }}
      </text>
      <text class="empty__desc">挑一门开始吧，学完会自动记在这里</text>
      <view class="empty__btn" hover-class="empty__btn--active" @click="goFindCourse">
        去找课程
      </view>
    </view>

    <view class="safe-bottom" />
  </view>
</template>

<style lang="scss" scoped>
/* ---- 页签 ---- */
.tabs {
  display: flex;
  background-color: var(--color-surface);
  border-bottom: 1rpx solid var(--color-border);
}

.tab {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  height: 88rpx;
  font-size: 30rpx;
  color: var(--color-text-2);

  &--active {
    font-weight: 600;
    color: var(--color-text);
  }
}

.tab__count {
  margin-left: 8rpx;
  padding: 0 10rpx;
  font-size: 20rpx;
  line-height: 1.7;
  color: var(--color-text-3);
  background-color: var(--color-surface-2);
  border-radius: 16rpx;
}

/* 激活下划线：与顶栏同宽的一小段，居中 */
.tab__bar {
  position: absolute;
  bottom: 0;
  left: 50%;
  width: 56rpx;
  height: 6rpx;
  background-color: var(--color-main);
  border-radius: 6rpx 6rpx 0 0;
  transform: translateX(-50%);
}

/* ---- 列表 ---- */
.list {
  padding: 24rpx;
}

.item {
  display: flex;
  padding: 20rpx;
  margin-bottom: 20rpx;

  &--active {
    background-color: var(--color-surface-2);
  }
}

.item__cover {
  flex-shrink: 0;
  width: 200rpx;
  height: 120rpx;
  margin-right: 20rpx;
  border-radius: 12rpx;
}

.item__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
}

.item__name {
  display: -webkit-box;
  overflow: hidden;
  font-size: 28rpx;
  line-height: 1.4;
  color: var(--color-text);
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.item__sub {
  margin-top: 6rpx;
  font-size: 22rpx;
  color: var(--color-text-3);
}

/* ---- 进度 ---- */
.progress {
  margin-top: 12rpx;
}

.progress__track {
  height: 8rpx;
  overflow: hidden;
  background-color: var(--color-surface-2);
  border-radius: 4rpx;
}

.progress__fill {
  height: 100%;
  background-color: var(--color-main);
  border-radius: 4rpx;
  transition: width 0.3s ease;
}

.progress__text {
  display: block;
  margin-top: 8rpx;
  font-size: 20rpx;
  color: var(--color-text-3);
}

/* ---- 空态 ---- */
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 160rpx 60rpx;
}

/* 空态图标：一本打开的书（两个倾斜的矩形） */
.empty__icon {
  position: relative;
  width: 120rpx;
  height: 90rpx;
  margin-bottom: 32rpx;
  border: 6rpx solid var(--color-text-4);
  border-radius: 8rpx;

  &::before {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 50%;
    width: 6rpx;
    background-color: var(--color-text-4);
    content: '';
    transform: translateX(-50%);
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
