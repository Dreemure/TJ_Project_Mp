<script setup lang="ts">
import { onShow } from '@dcloudio/uni-app'
/**
 * 「我的」页（tabBar 第二项）。
 *
 * 结构：用户信息卡 → 我的学习（数据概览）→ 功能列表 → 退出登录。
 *
 * <h3>关于登录态</h3>
 * 按"未登录 / 已登录"两种状态渲染：
 *   - 未登录：头像与昵称显示占位，点击跳登录；
 *   - 已登录：读 `userStore` 展示真实信息，并在**每次页面显示时刷新一次**。
 *
 * <p>为什么要在 `onShow` 里刷新：这个页面的数据来自登录时写进 store 的快照。
 * 如果账号在别处被改（改了昵称、被禁用），页面会一直显示旧值，所以要每次显示时拉一次。
 *
 * <p>⚠️ 被禁用的账号**不会**被自动踢下线：封禁走的是 **403**（`账号已被禁用，请联系管理员`），
 * 而请求层只对 **401** 做"清 token + 跳登录"（403 里还有"越权"这一大类，一起跳会误伤）。
 * 所以这个页面拿到 403 时只会弹一句后端的提示，登录态仍在 —— 这是**有意保留**的边界：
 * 让用户看到"账号被禁用"这句话，比把他扔回登录页（然后登录再失败一次）更有用。
 */
import { computed, ref } from 'vue'

import { logout } from '@/api/auth'
import { fetchAllMyLearning } from '@/api/learning'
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

/** 学习数据概览。数字来自 `GET /api/learning/my-courses`（本地分桶），口径见下 */
interface StatItem {
  label: string
  value: string
}

/** 拿不到真实数字时的占位符 */
const PLACEHOLDER = '—'

/**
 * 学习概览是否已经**真的拉到数据**。
 *
 * <p>⚠️ 它决定的是"显示 0 还是显示 —"。返回 0 是一句断言（"你确实一门课都没学"），
 * 只有请求成功、且列表为空时才能这么说；请求失败或没登录时我们**不知道**有几门课，
 * 那时显示 0 就是在编数据 —— 用户会以为自己买过的课没了。
 */
const statsLoaded = ref(false)
/** 在学课程数（`status !== 2`：含未学习 / 学习中 / 已失效，与"学习中心"同一分桶规则） */
const learningCount = ref(0)
/** 已学完课程数（`status === 2`） */
const finishedCount = ref(0)

/**
 * 刷新学习概览。
 *
 * <p>用 `fetchAllMyLearning()`（跨页）而不是只取第一页：这里要的是**总数**，
 * 只数第一页会把"学了 80 门课"的用户显示成 50，而页面上没有任何地方能看出它被截断了。
 *
 * <p>失败静默：与 {@link refreshUser} 同一套理由（401 时请求层已经清 token + 跳登录，
 * 这里再弹一次就是重复提示）。
 */
async function refreshStats(): Promise<void> {
  if (!userStore.isLoggedIn) {
    // 退出登录后必须复位，否则会把上一个人的学习数据留在页面上
    statsLoaded.value = false
    return
  }
  try {
    const data = await fetchAllMyLearning()
    learningCount.value = data.learning.length
    finishedCount.value = data.finished.length
    statsLoaded.value = true
  }
  catch {
    statsLoaded.value = false
  }
}

/**
 * 三个统计格。
 *
 * <h3>「学习时长」为什么是 `—` 而不是 0</h3>
 * 后端**没有**这个字段，而且不是"暂时没接"——`MyCourseView` 的 12 个字段里没有任何
 * 时间累加量：`latestLearnTime` 是"最近一次学习的时间点"（不是时长），
 * `learning_record.moment` 是"视频当前播放到第几秒"（把各课相加会把拖进度条算成学习时长）。
 * 没有可靠口径就不填数字，这一格如实显示 `—`。真要这个指标，得先在后端加一个
 * "按小节累计观看秒数"的字段，那是另一件事。
 */
const stats = computed<StatItem[]>(() => [
  { label: '在学课程', value: statsLoaded.value ? String(learningCount.value) : PLACEHOLDER },
  { label: '已学完', value: statsLoaded.value ? String(finishedCount.value) : PLACEHOLDER },
  { label: '学习时长(时)', value: PLACEHOLDER },
])

onShow(() => {
  void refreshUser()
  void refreshStats()
})

/** 功能列表。`url` 为空表示目标页面还没做，点击会给出明确提示而不是静默无反应 */
interface MenuItem {
  key: string
  label: string
  url?: string
}

const menuItems: MenuItem[] = [
  { key: 'assistant', label: '学习助手', url: '/pages/assistant/index' },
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

/** 是否正在退出登录：挡住"确认弹窗到接口返回"之间的重复点击 */
const loggingOut = ref(false)

/**
 * 退出登录：二次确认 → 调接口 → **无论成功失败都清本地登录态** → 回登录页。
 *
 * <h3>为什么是这个顺序（每一步都不能换）</h3>
 * <ol>
 *   <li>二次确认：退出是**破坏性**操作（要重新登录才能看课程/订单），
 *       小程序里误触一次的成本是"重新走一遍登录"；</li>
 *   <li>**先取 refreshToken 再调接口**：`clear()` 之后它就没了。而带不带它
 *       决定服务端是"只杀本机这条会话"还是"杀掉该账号全部会话"——
 *       详见 `api/auth.ts` 的 `logout` 注释（不带 = 用户在其它设备上一起被踢）；</li>
 *   <li>**失败也必须清本地**：只清服务端不清本地的话，用户会卡在
 *       "页面看起来还登录着、但每个请求都 401"的状态里：资料拉不到、课程列表空、
 *       点什么都没反应。留着一条可能没注销的服务端会话，比让用户卡在幽灵登录态里好得多，
 *       而且这件事可以如实说出来（见下面的提示语）。</li>
 * </ol>
 */
function handleLogout(): void {
  if (loggingOut.value) {
    return
  }
  uni.showModal({
    title: '退出登录',
    content: '退出后需要重新登录才能查看课程与订单',
    confirmText: '退出',
    success: (res) => {
      if (res.confirm) {
        void doLogout()
      }
    },
  })
}

async function doLogout(): Promise<void> {
  loggingOut.value = true

  const { refreshToken } = userStore
  /** 服务端是否也算退干净了 —— 只影响提示语，不影响"清本地 + 回登录页"这两个动作 */
  let revoked = false
  try {
    await logout(refreshToken ? { refreshToken } : undefined)
    revoked = true
  }
  catch {
    // 失败原因由请求层提示（401 它会顺手清 token）；这里只负责继续走完本地清理
  }
  finally {
    loggingOut.value = false
  }

  userStore.clear()

  uni.showToast({
    title: revoked ? '已退出登录' : '已退出本机，但服务端会话可能未注销',
    icon: 'none',
    duration: 2500,
  })
  // 延迟跳转，让提示能被看到（与请求层处理 401 用的是同一个节奏）
  setTimeout(() => {
    // ⚠️ 用 `reLaunch` 而不是 `navigateTo`：退出后不该还能"返回"到刚才那个页面，
    //    否则用户一按返回又看到"我的"，会以为没退成功
    uni.reLaunch({ url: '/pages/login/index' })
  }, 900)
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

    <!--
      退出登录：单独一张卡、只在已登录时出现。
      ⚠️ 它是**独立一行**而不是挂在"设置"上：让用户点"设置"（中性入口）时直接被登出，
      是一个比"设置待接入"更糟的交互。破坏性动作必须由它自己的名字标出来。
    -->
    <view v-if="isLoggedIn" class="section card">
      <view class="menu menu--first menu--logout" hover-class="menu--active" @click="handleLogout">
        <text class="menu__label menu__label--logout">{{ loggingOut ? '正在退出…' : '退出登录' }}</text>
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

/* 退出登录：单行独立成卡，居中显示（它不是一个"入口"，而是一个动作） */
.menu--logout {
  justify-content: center;
}

/* 破坏性动作用语义错误色标出来，避免和上面的普通入口混淆 */
.menu__label--logout {
  color: var(--color-error);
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
