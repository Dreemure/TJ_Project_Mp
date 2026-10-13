<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
/**
 * 「我的」页（tabBar 第二项）。
 *
 * 结构：用户信息卡 → 我的学习（数据概览）→ 功能列表。
 *
 * <h3>关于登录态</h3>
 * 按"未登录 / 已登录"两种状态渲染：
 *   - 未登录：头像与昵称显示占位，点击跳登录；
 *   - 已登录：读 `userStore` 展示真实信息，并在**每次页面显示时刷新一次**。
 *
 * <p>为什么要在 `onShow` 里刷新：这个页面的数据来自登录时写进 store 的快照。
 * 如果账号在别处被改（改了昵称、被禁用），页面会一直显示旧值；
 * 账号被禁用时更需要尽早发现 —— 那一次请求会拿到 401，
 * 请求层统一清 token + 跳登录，用户不会对着一个"看起来已登录"的页面点半天。
 */
import { computed } from 'vue'

import { getCurrentUser } from '@/api/user'
import { useUserStore } from '@/stores/user'

const userStore = useUserStore()

/** 是否已登录：统一用 store 的 `isLoggedIn`，不在页面里各自判断 token */
const isLoggedIn = computed<boolean>(() => userStore.isLoggedIn)

const displayName = computed<string>(() => userStore.userInfo?.name || '未登录')
const displayDesc = computed<string>(() =>
  isLoggedIn.value ? '学员' : '点击登录，同步学习记录',
)

/**
 * 刷新账号信息。
 *
 * <p>失败的两种情况都不该打扰用户：网络抖动（静默）、token 失效（请求层已经
 * 清 token 并跳登录页了，这里再弹一次就是重复提示）。所以整个 catch 是空的，
 * 但要写出来 —— 不写的话未处理的 rejection 会在小程序端打印一坨看不懂的日志。
 */
async function refreshUser(): Promise<void> {
  if (!userStore.isLoggedIn) {
    return
  }
  try {
    userStore.setUserInfo(await getCurrentUser())
  }
  catch {
    // 见上：静默失败
  }
}

onShow(() => {
  void refreshUser()
})

/** 学习数据概览。TODO 接口：后端目前没有学习统计端点（只有我的课程列表） */
interface StatItem {
  label: string
  value: number
}

const stats: StatItem[] = [
  { label: '在学课程', value: 0 },
  { label: '已学完', value: 0 },
  { label: '学习时长(时)', value: 0 },
]

/** 功能列表。`url` 为空表示目标页面还没做，点击会给出明确提示而不是静默无反应 */
interface MenuItem {
  key: string
  label: string
  url?: string
}

const menuItems: MenuItem[] = [
  // 已经做好的页面直接给 url；没有 url 的表示目标页还没做，
  // 点击会给出明确提示（而不是静默无反应，那会让人以为点击失效）
  { key: 'course', label: '我的课程', url: '/pages/learning/index' },
  { key: 'order', label: '我的订单' },
  { key: 'note', label: '我的笔记' },
  { key: 'qa', label: '我的问答' },
  { key: 'setting', label: '设置' },
  { key: 'about', label: '关于我们' },
]

function handleLogin(): void {
  uni.navigateTo({ url: '/pages/login/index' })
}

function handleMenu(item: MenuItem): void {
  // 未登录时，除「关于我们」外都先引导登录 —— 这些页面全依赖账号数据，
  // 让用户先点进去再看空数据是更差的体验
  if (!isLoggedIn.value && item.key !== 'about') {
    handleLogin()
    return
  }
  if (item.url) {
    uni.navigateTo({ url: item.url })
    return
  }
  uni.showToast({ title: `${item.label} 待接入`, icon: 'none' })
}

/** 点用户卡：未登录去登录页，已登录进个人资料 */
function handleUserTap(): void {
  if (!isLoggedIn.value) {
    handleLogin()
    return
  }
  uni.navigateTo({ url: '/pages/my/profile' })
}
</script>

<template>
  <view class="page">
    <NavBar title="我的" :show-back="false" />

    <!-- 用户信息卡：未登录时整块可点，登录后点击进个人资料 -->
    <view class="profile" hover-class="profile--active" @click="handleUserTap">
      <view class="profile__avatar">
        <!-- 有头像就用真实图片，否则用一个 CSS 首字头像（不引占位图资源） -->
        <image
          v-if="isLoggedIn && userStore.userInfo?.icon"
          class="profile__avatar-img"
          :src="userStore.userInfo.icon"
          mode="aspectFill"
        />
        <text v-else class="profile__avatar-text">{{ displayName.slice(0, 1) }}</text>
      </view>
      <view class="profile__info">
        <text class="profile__name">{{ displayName }}</text>
        <text class="profile__desc">{{ displayDesc }}</text>
      </view>
    </view>

    <!-- 学习数据概览 -->
    <view class="section card">
      <view class="stats">
        <view v-for="item in stats" :key="item.label" class="stats__item">
          <text class="stats__value">{{ item.value }}</text>
          <text class="stats__label">{{ item.label }}</text>
        </view>
      </view>
    </view>

    <!-- 功能列表 -->
    <view class="section card">
      <view
        v-for="(item, index) in menuItems"
        :key="item.key"
        class="menu"
        :class="{ 'menu--first': index === 0 }"
        hover-class="menu--active"
        @click="handleMenu(item)"
      >
        <text class="menu__label">{{ item.label }}</text>
        <!-- 右箭头用纯 CSS 画（旋转的两边框），不引图标字体 -->
        <view class="menu__arrow" />
      </view>
    </view>

    <view class="safe-bottom" />
  </view>
</template>

<style lang="scss" scoped>
.section {
  margin: 24rpx;
}

/* ---- 用户信息卡 ---- */
.profile {
  display: flex;
  align-items: center;
  padding: 48rpx 32rpx 40rpx;

  &--active {
    opacity: 0.85;
  }
}

.profile__avatar {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 120rpx;
  height: 120rpx;
  margin-right: 24rpx;
  overflow: hidden;
  background-color: var(--color-main);
  border-radius: 50%;
}

.profile__avatar-img {
  width: 100%;
  height: 100%;
}

.profile__avatar-text {
  font-size: 48rpx;
  font-weight: 600;
  color: #fff;
}

.profile__info {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.profile__name {
  overflow: hidden;
  font-size: 36rpx;
  font-weight: 600;
  color: var(--color-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile__desc {
  margin-top: 8rpx;
  font-size: 24rpx;
  color: var(--color-text-3);
}

/* ---- 数据概览 ---- */
.stats {
  display: flex;
  padding: 32rpx 0;
}

.stats__item {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
}

.stats__value {
  font-size: 40rpx;
  font-weight: 600;
  color: var(--color-text);
}

.stats__label {
  margin-top: 8rpx;
  font-size: 24rpx;
  color: var(--color-text-3);
}

/* ---- 功能列表 ---- */
.menu {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 100rpx;
  padding: 0 24rpx;
  border-top: 1rpx solid var(--color-border);

  &--first {
    border-top: none;
  }

  &--active {
    background-color: var(--color-surface-2);
  }
}

.menu__label {
  font-size: 30rpx;
  color: var(--color-text);
}

/* 右箭头：一个带两边框的方块旋转 45°，与 NavBar 的返回箭头同一手法 */
.menu__arrow {
  width: 16rpx;
  height: 16rpx;
  border-top: 3rpx solid var(--color-text-4);
  border-right: 3rpx solid var(--color-text-4);
  transform: rotate(45deg);
}

.safe-bottom {
  height: calc(40rpx + env(safe-area-inset-bottom));
}
</style>
