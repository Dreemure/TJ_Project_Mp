<script setup lang="ts">
import type { CourseDetail, CourseSection } from '@/api/course'
import { onLoad } from '@dcloudio/uni-app'

/**
 * 课程详情页。
 *
 * 结构：封面头图 → 课程信息（名称/讲师/节数/价格）→ 讲师介绍 → 目录（可折叠）→ 底部报名栏。
 *
 * <h3>关键处理</h3>
 * 1. **底部报名栏是 fixed 的**，所以内容区必须留出等高占位，
 *    否则最后一段目录会被永久遮住（这类问题在真机上很常见，模拟器窗口高时看不出来）。
 * 2. **页码通过路由参数拿**，不是 props —— 小程序页面之间只能靠 URL 传参。
 *    ⚠️ 路由参数是**字符串**，而课程 id 本来就是雪花字符串（19 位十进制），
 *    所以这里**直接原样用**。之前那版把它 `Number()` 成数字再比较，
 *    那个写法在 19 位 id 上会丢精度（2^53 以上），表现为"列表里有、点进去说课程不存在"。
 *    以前没错只是因为占位数据的 id 是 1~6 这种小数字。
 * 3. **详情与目录分两次请求**：详情接口的数据量大，目录（可能上百个节点）
 *    放在另一个端点上按需拉；两者都失败才认为课程不可用。
 */
import { computed, ref } from 'vue'
import {
  courseMeta,
  coverColor,
  fetchCourseDetail,
  fetchCourseSections,
  formatDuration,
  formatPrice,
  teacherText,
} from '@/api/course'
import { createOrder, ORDER_STATUS } from '@/api/order'
import { applyMiniAppPay, queryPayResult, requestPayment } from '@/api/pay'
import SkeletonCourseDetail from '@/components/SkeletonCourseDetail.vue'
import { useUserStore } from '@/stores/user'
import { formatDurationLong } from '@/utils/datetime'
import { ApiError } from '@/utils/request'

const userStore = useUserStore()

/** 课程 id（雪花字符串）。未拿到时为 null，页面显示加载态 */
const courseId = ref<string | null>(null)

/** 课程详情；未加载完 / 加载失败时为 null */
const course = ref<CourseDetail | null>(null)

/** 章节目录（两级树） */
const sections = ref<CourseSection[]>([])

/** 是否正在加载 —— 用来区分"加载中"与"课程不存在"，否则会先闪一下"不存在" */
const loading = ref(true)

/** 目录里展开的章索引集合；默认展开第一章 */
const expanded = ref<Set<number>>(new Set([0]))

/** 是否已报名：初值取后端返回的 `purchased`（带 token 时才有意义） */
const enrolled = ref(false)

/** 支付进行中：防止重复点击下单 */
const paying = ref(false)

onLoad((options) => {
  // ⚠️ URL 参数是字符串，而课程 id 本来就是字符串 —— 原样用，不要 Number()
  const id = options?.id
  courseId.value = id ? String(id) : null
  if (!courseId.value) {
    loading.value = false
    return
  }
  void load()
})

/**
 * 拉详情 + 目录。
 *
 * <p>目录失败**不应该**让整页变成"课程不存在"：详情拉到了就先把课程信息渲染出来，
 * 目录空着（用户看到的是"课程目录"标题下没有内容，比整页错误可接受）。
 * 所以详情用 await（失败直接进 catch），目录用单独的 catch 兜住。
 */
async function load(): Promise<void> {
  if (!courseId.value) {
    return
  }
  loading.value = true
  try {
    const detail = await fetchCourseDetail(courseId.value)
    course.value = detail
    // 已购状态以服务端为准（未登录时后端恒返回 false）
    enrolled.value = detail.purchased
  }
  catch {
    // 404（下架/不存在）与网络失败都落到这里；请求层已经提示过原因
    course.value = null
    loading.value = false
    return
  }

  try {
    sections.value = await fetchCourseSections(courseId.value)
  }
  catch {
    sections.value = []
  }
  loading.value = false
}

/**
 * 总时长文案。
 *
 * <p>优先用后端给的 `mediaDuration`（课程总时长，秒）；它是 0（库里没维护）时
 * 退回到"把目录里各小节时长加起来"——两条路都比"写死一个约数"诚实。
 */
const durationLabel = computed(() => {
  const fromApi = course.value?.mediaDuration ?? 0
  const seconds = fromApi > 0
    ? fromApi
    : sections.value.reduce((sum, s) => sum + s.chapters.reduce((acc, c) => acc + c.duration, 0), 0)
  return seconds > 0 ? `约 ${formatDurationLong(seconds)}` : '时长待完善'
})

/**
 * 讲师简介。
 *
 * <p>⚠️ 课程本身**没有**"课程介绍 / 适用人群"这两个字段 ——
 * `tj_course.course` 表里没有，它们在同库的 `course_content` 表里
 * （列名 `course_introduce` / `use_people` / `course_detail`），
 * 而后端的课程详情接口**没有读那张表**。所以页面上原来那块"课程介绍"
 * 没有数据源，只能拿讲师简介顶上（`teachers[].intro` 是真有的）。
 * 这是后端的一处缺口，已记录在交付说明里，前端不做假的占位文案。
 */
const teacherIntro = computed(() => {
  const intros = (course.value?.teachers ?? []).map(t => t.intro).filter((x): x is string => !!x)
  return intros.length > 0 ? intros.join('\n') : ''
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

/** 小节点击：可试看或已报名就能学，否则提示先报名 */
function handleChapterClick(playable?: boolean): void {
  if (playable || enrolled.value) {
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

  // 未登录先登录：下单与支付都依赖 token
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
 * 发起支付（真实链路）。
 *
 * <h3>四步，顺序不能变</h3>
 * <ol>
 *   <li>`POST /api/order/create` 创建**业务订单**，拿订单号。
 *       ⚠️ 必须传课程 id 而不是金额 —— 后端不接受前端传的金额（防改价），
 *       价格一律以数据库为准。</li>
 *   <li>**0 元订单直接结束**：`needPay === false` 表示免费课，后端下单即开通。
 *       这一步跳过支付面板是**必须**的：微信要求 `total_fee > 0`，
 *       让用户进一个"应付 0 元"的支付流程只会得到一个失败。</li>
 *   <li>`POST /api/pay/prepay` 预下单，拿二次签名后的 5 个参数；</li>
 *   <li>`uni.requestPayment` 调起面板，然后**以服务端为准**再查一次结果
 *       （微信是异步通知，面板回调成功不等于钱已到账）。</li>
 * </ol>
 *
 * <p>409（已拥有该课程）单独处理：这不是"支付失败"，而是"你已经买过了"，
 * 应该把按钮切成"继续学习"，而不是让用户反复点。
 */
async function startPay(c: CourseDetail): Promise<void> {
  paying.value = true
  try {
    // 1. 创建业务订单
    const order = await createOrder([c.id])

    // 2. 免费课：下单即开通，跳过支付面板
    if (!order.needPay) {
      enrolled.value = true
      uni.showToast({ title: '报名成功', icon: 'success' })
      return
    }

    // 3. 预下单（openid 由服务端从账号里取，前端不需要也不应该传）
    const prepay = await applyMiniAppPay(order.id)

    // 4. 调起支付面板
    await requestPayment(prepay.payParams)

    // 5. 以服务端为准确认结果（订单状态 2=已支付 / 5=已报名）
    const result = await queryPayResult(order.id)
    if (result.orderStatus === ORDER_STATUS.PAID || result.orderStatus === ORDER_STATUS.ENROLLED) {
      enrolled.value = true
      uni.showToast({ title: '支付成功', icon: 'success' })
    }
    else {
      uni.showToast({ title: '支付结果确认中，请稍后查看订单', icon: 'none', duration: 2500 })
    }
  }
  catch (e) {
    // 409：已拥有该课程（后端在 msg 里带了课程名）。这不是失败，是把状态纠正过来
    if (e instanceof ApiError && e.code === 409) {
      enrolled.value = true
      uni.showToast({ title: e.message || '你已拥有该课程', icon: 'none', duration: 2500 })
      return
    }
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

    <SkeletonCourseDetail v-if="loading && !course" />

    <template v-else-if="course">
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
          <text class="info__sub">{{ teacherText(course) }}</text>
          <text class="info__sub">{{ courseMeta(course) }}</text>
        </view>
        <view class="info__foot">
          <text class="info__price" :class="course.price === 0 ? 'info__price--free' : ''">
            {{ formatPrice(course.price) }}
          </text>
          <text class="info__duration">共 {{ course.sectionNum }} 节 · {{ durationLabel }}</text>
        </view>
      </view>

      <!--
        讲师介绍。
        ⚠️ 这里原来放的是"课程介绍 / 适用人群"，但后端课程详情**没有这两个字段**
        （`tj_course.course` 表里没有，它们在 `course_content` 表且后端没读）。
        与其显示空的段落，不如展示真实存在的讲师简介。
      -->
      <view v-if="teacherIntro" class="section card">
        <text class="section__title">讲师介绍</text>
        <text class="section__text">{{ teacherIntro }}</text>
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

    <!-- 加载中：不能先显示"课程不存在"，那是加载失败之后才成立的结论 -->
    <!-- 课程不存在（下架 / 已删除 / id 非法，后端统一返回 404） -->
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
