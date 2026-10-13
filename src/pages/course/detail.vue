<script setup lang="ts">
import type { CourseDetail } from '@/api/course'
import { onLoad } from '@dcloudio/uni-app'

/**
 * 课程详情页。
 *
 * 结构：封面头图 → 课程信息（名称/讲师/人数/价格）→ 目录（可折叠）→ 底部报名栏。
 *
 * <h3>两个关键处理</h3>
 * 1. **底部报名栏是 fixed 的**，所以内容区必须留出等高占位，
 *    否则最后一段目录会被永久遮住（这类问题在真机上很常见，模拟器窗口高时看不出来）。
 * 2. **页码通过路由参数拿**，不是 props —— 小程序页面之间只能靠 URL 传参。
 *    `onLoad` 拿到的 `id` 是字符串，必须显式转数字，否则 `fetchCourseDetail('3')`
 *    与 `id === 3` 的严格比较会失败（`'3' !== 3`）。
 */
import { computed, ref } from 'vue'
import {

  coverColor,
  fetchCourseDetail,
  fetchCourseSections,
  formatDuration,
  formatPrice,
} from '@/api/course'
import { applyMiniAppPay, queryPayResult, requestPayment } from '@/api/pay'
import { useUserStore } from '@/stores/user'

const userStore = useUserStore()

/** 课程 id。未拿到时为 null，页面显示加载态 */
const courseId = ref<number | null>(null)

/** 目录里展开的章索引集合；默认展开第一章 */
const expanded = ref<Set<number>>(new Set([0]))

/** 是否已报名（占位：真实场景来自接口返回的 enrolled 字段 + 本地下单结果） */
const enrolled = ref(false)

/** 支付进行中：防止重复点击下单 */
const paying = ref(false)

onLoad((options) => {
  // ⚠️ URL 参数一定是字符串，必须转数字 —— 见文件头注释
  const raw = options?.id
  const id = Number(raw)
  courseId.value = Number.isFinite(id) && id > 0 ? id : null
})

const course = computed(() => (courseId.value ? fetchCourseDetail(courseId.value) : null))

const sections = computed(() => (courseId.value ? fetchCourseSections(courseId.value) : []))

/** 总时长（秒）→ 用于显示 "共 42 节 · 约 8.5 小时" */
const totalDuration = computed(() =>
  sections.value.reduce(
    (sum, s) => sum + s.chapters.reduce((acc, c) => acc + c.duration, 0),
    0,
  ),
)

const durationLabel = computed(() => {
  const hours = totalDuration.value / 3600
  return hours >= 1 ? `约 ${hours.toFixed(1)} 小时` : `约 ${Math.round(totalDuration.value / 60)} 分钟`
})

function toggleChapter(index: number): void {
  const next = new Set(expanded.value)
  if (next.has(index))
    next.delete(index)
  else next.add(index)
  expanded.value = next
}

function goBack(): void {
  const pages = getCurrentPages()
  if (pages.length > 1)
    uni.navigateBack()
  else uni.reLaunch({ url: '/pages/index' })
}

/** 小节点击：免费的可试看，付费的提示先报名 */
function handleChapterClick(free?: boolean): void {
  if (free || enrolled.value) {
    uni.showToast({ title: '播放器待接入', icon: 'none' })
    return
  }
  uni.showToast({ title: '报名后可学习', icon: 'none' })
}

/** 报名 / 立即学习 */
function handleEnroll(): void {
  if (enrolled.value) {
    uni.showToast({ title: '学习页待接入', icon: 'none' })
    return
  }
  if (paying.value || !course.value) {
    return
  }

  // 未登录先登录：支付与订单都依赖账号
  if (!userStore.isLoggedIn) {
    uni.navigateTo({ url: '/pages/login/index' })
    return
  }

  const c = course.value
  uni.showModal({
    title: '确认报名',
    content: `课程：${c.name}\n价格：${formatPrice(c.price)}`,
    success: (res) => {
      if (res.confirm) {
        void startPay(c)
      }
    },
  })
}

/**
 * 发起支付。
 *
 * <h3>完整链路（真实环境）</h3>
 * <ol>
 *   <li>`POST /trade/v2/orders` 创建交易订单，拿到业务订单号；</li>
 *   <li>`POST /pay/v2/pay-orders/mini-app` 申请支付，拿到调起支付面板的 5 个参数；</li>
 *   <li>`uni.requestPayment` 调起微信支付面板；</li>
 *   <li>支付后**以服务端为准**再查一次结果 —— 面板回调成功不等于到账
 *       （微信是异步通知，见 `queryPayResult` 的注释）。</li>
 * </ol>
 *
 * <p>⚠️ 第 2 步需要 openid，而 openid 要先完成微信登录
 * （后端 user 表还没落库 openid）。所以在补齐之前，这里会拿到**说明原因的**业务错误，
 * 页面把错误原样提示出来 —— 不做假成功。详见 `TJ_Project_Api/docs/miniapp-login.md`。</p>
 */
async function startPay(c: CourseDetail): Promise<void> {
  paying.value = true
  try {
    // 1. 创建业务订单。TODO 接口：`POST /trade/v2/orders`
    //    真实实现是 `const orderNo = await createOrder({ courseId: c.id })`；
    //    当前用课程 id 占位，让链路能走到"申请支付"并暴露真实错误，
    //    而不是在第一步就抛一个与支付无关的异常。
    const orderNo = c.id

    // 2. 申请支付。openId 暂无来源（登录链路未补齐），传空串会让后端给出
    //    "小程序支付需要 openid：请先完成微信登录..." 的明确提示 —— 这正是当前阶段的预期。
    const payParams = await applyMiniAppPay({
      bizOrderNo: orderNo,
      bizUserId: Number(userStore.userInfo?.id ?? 0),
      amount: c.price,
      orderInfo: c.name,
      openId: userStore.userInfo?.openId ?? '',
    })

    // 3. 调起支付面板
    await requestPayment(payParams)

    // 4. 以服务端为准确认结果（2 = 支付成功，与后端 PayStatus.TRADE_SUCCESS 一致）
    const result = await queryPayResult(orderNo)
    if (result.status === 2) {
      enrolled.value = true
      uni.showToast({ title: '支付成功', icon: 'success' })
    }
    else {
      uni.showToast({ title: '支付结果确认中，请稍后查看订单', icon: 'none', duration: 2500 })
    }
  }
  catch (e) {
    const message = e instanceof Error ? e.message : '支付失败，请重试'
    uni.showToast({ title: message, icon: 'none', duration: 3000 })
  }
  finally {
    paying.value = false
  }
}
</script>

<template>
  <view class="page">
    <NavBar title="课程详情" :show-back="true" @back="goBack" />

    <template v-if="course">
      <!-- 封面头图：没有真实封面时用按 id 取色的色块，避免破图 -->
      <view class="hero" :style="{ backgroundColor: coverColor(course.id) }">
        <view v-if="course.price === 0" class="hero__badge">
          免费
        </view>
      </view>

      <!-- 课程信息 -->
      <view class="info card">
        <text class="info__name">{{ course.name }}</text>
        <view class="info__meta">
          <text class="info__sub">{{ course.teacher }}</text>
          <text class="info__sub">{{ course.sold }} 人在学</text>
        </view>
        <view class="info__foot">
          <text class="info__price" :class="course.price === 0 ? 'info__price--free' : ''">
            {{ formatPrice(course.price) }}
          </text>
          <text class="info__duration">共 {{ course.sections ?? 0 }} 节 · {{ durationLabel }}</text>
        </view>
      </view>

      <!-- 课程介绍 -->
      <view v-if="course.introduce" class="section card">
        <text class="section__title">课程介绍</text>
        <text class="section__text">{{ course.introduce }}</text>
        <text v-if="course.usePeople" class="section__label">适用人群</text>
        <text class="section__text">{{ course.usePeople }}</text>
      </view>

      <!-- 目录：可折叠，减少长页面滚动成本 -->
      <view class="section card">
        <text class="section__title">课程目录</text>
        <view v-for="(sec, ci) in sections" :key="sec.name" class="chapter">
          <view class="chapter__head" hover-class="chapter__head--active" @click="toggleChapter(ci)">
            <text class="chapter__name">{{ sec.name }}</text>
            <view class="chapter__arrow" :class="{ 'chapter__arrow--open': expanded.has(ci) }" />
          </view>

          <view v-if="expanded.has(ci)" class="chapter__body">
            <view
              v-for="ch in sec.chapters"
              :key="ch.id"
              class="lesson"
              hover-class="lesson--active"
              @click="handleChapterClick(ch.free)"
            >
              <view class="lesson__play" />
              <text class="lesson__name">{{ ch.name }}</text>
              <text v-if="ch.free" class="lesson__free">试看</text>
              <text class="lesson__dur">{{ formatDuration(ch.duration) }}</text>
            </view>
          </view>
        </view>
      </view>

      <!-- 底部占位：与 fixed 的报名栏等高，否则最后一段内容会被永久遮住 -->
      <view class="bottom-hold" />
    </template>

    <!-- 课程不存在（比如 id 非法或被删除） -->
    <view v-else class="missing">
      <text class="missing__title">课程不存在或已下架</text>
      <view class="missing__btn" hover-class="missing__btn--active" @click="goBack">
        返回
      </view>
    </view>

    <!-- 底部报名栏 -->
    <view v-if="course" class="bottombar">
      <view class="bottombar__inner">
        <view class="bottombar__price">
          <text class="bottombar__label">课程价格</text>
          <text
            class="bottombar__value"
            :class="course.price === 0 ? 'bottombar__value--free' : ''"
          >
            {{ formatPrice(course.price) }}
          </text>
        </view>
        <view
          class="bottombar__btn"
          :class="{ 'bottombar__btn--disabled': paying }"
          hover-class="bottombar__btn--active"
          @click="handleEnroll"
        >
          {{
            paying
              ? '处理中…'
              : enrolled
                ? '继续学习'
                : course.price === 0
                  ? '免费报名'
                  : '立即报名'
          }}
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.section {
  margin: 24rpx;
  padding: 24rpx;
}

.section__title {
  display: block;
  margin-bottom: 16rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: var(--color-text);
}

.section__text {
  display: block;
  font-size: 26rpx;
  line-height: 1.7;
  color: var(--color-text-2);
}

.section__label {
  display: block;
  margin-top: 20rpx;
  margin-bottom: 8rpx;
  font-size: 26rpx;
  font-weight: 600;
  color: var(--color-text);
}

/* ---- 封面 ---- */
.hero {
  position: relative;
  width: 100%;
  height: 360rpx;
}

.hero__badge {
  position: absolute;
  right: 24rpx;
  bottom: 24rpx;
  padding: 6rpx 20rpx;
  font-size: 24rpx;
  color: #fff;
  background-color: var(--color-success);
  border-radius: 24rpx;
}

/* ---- 课程信息 ---- */
.info {
  margin: 24rpx;
  padding: 24rpx;
}

.info__name {
  display: block;
  font-size: 36rpx;
  font-weight: 600;
  line-height: 1.4;
  color: var(--color-text);
}

.info__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 12rpx;
}

.info__sub {
  font-size: 24rpx;
  color: var(--color-text-3);
}

.info__foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-top: 20rpx;
}

.info__price {
  font-size: 40rpx;
  font-weight: 600;
  color: var(--color-accent);

  &--free {
    color: var(--color-success);
  }
}

.info__duration {
  font-size: 24rpx;
  color: var(--color-text-3);
}

/* ---- 目录 ---- */
.chapter {
  border-top: 1rpx solid var(--color-border);

  &:first-of-type {
    border-top: none;
  }
}

.chapter__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 88rpx;

  &--active {
    opacity: 0.7;
  }
}

.chapter__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 28rpx;
  color: var(--color-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 折叠箭头：向下 → 展开时旋转 180° */
.chapter__arrow {
  flex-shrink: 0;
  width: 14rpx;
  height: 14rpx;
  margin-left: 16rpx;
  border-right: 3rpx solid var(--color-text-4);
  border-bottom: 3rpx solid var(--color-text-4);
  transform: rotate(45deg) translate(-4rpx, -4rpx);
  transition: transform 0.2s ease;

  &--open {
    transform: rotate(-135deg) translate(-4rpx, -4rpx);
  }
}

.chapter__body {
  padding-bottom: 12rpx;
}

.lesson {
  display: flex;
  align-items: center;
  height: 76rpx;

  &--active {
    opacity: 0.7;
  }
}

/* 播放三角：用 border 画，省掉图标依赖 */
.lesson__play {
  flex-shrink: 0;
  width: 0;
  height: 0;
  margin-right: 16rpx;
  border-top: 10rpx solid transparent;
  border-bottom: 10rpx solid transparent;
  border-left: 16rpx solid var(--color-text-4);
}

.lesson__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 26rpx;
  color: var(--color-text-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lesson__free {
  margin-right: 12rpx;
  padding: 2rpx 10rpx;
  font-size: 20rpx;
  color: var(--color-main);
  border: 1rpx solid var(--color-main);
  border-radius: 4rpx;
}

.lesson__dur {
  flex-shrink: 0;
  font-size: 22rpx;
  color: var(--color-text-3);
}

/* ---- 底部报名栏 ---- */
.bottom-hold {
  height: calc(140rpx + env(safe-area-inset-bottom));
}

.bottombar {
  position: fixed;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 900;
  background-color: var(--color-surface);
  border-top: 1rpx solid var(--color-border);
  padding-bottom: env(safe-area-inset-bottom);
}

.bottombar__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 110rpx;
  padding: 0 24rpx;
}

.bottombar__price {
  display: flex;
  flex-direction: column;
}

.bottombar__label {
  font-size: 22rpx;
  color: var(--color-text-3);
}

.bottombar__value {
  font-size: 36rpx;
  font-weight: 600;
  color: var(--color-accent);

  &--free {
    color: var(--color-success);
  }
}

.bottombar__btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 320rpx;
  height: 80rpx;
  font-size: 30rpx;
  font-weight: 600;
  color: #fff;
  background-color: var(--color-accent);
  border-radius: 40rpx;

  &--active {
    background-color: var(--color-accent-hover);
  }

  /* 支付中：视觉上明确不可再点，避免重复下单 */
  &--disabled {
    background-color: var(--color-text-4);
  }
}

/* ---- 课程不存在 ---- */
.missing {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 160rpx 60rpx;
}

.missing__title {
  font-size: 30rpx;
  color: var(--color-text-2);
}

.missing__btn {
  margin-top: 40rpx;
  padding: 16rpx 56rpx;
  font-size: 28rpx;
  color: #fff;
  background-color: var(--color-main);
  border-radius: 40rpx;

  &--active {
    opacity: 0.85;
  }
}
</style>
