<script setup lang="ts">
import type { LearningItem, LearningOverview } from '@/api/learning'

/**
 * 学习中心（我的课程）。
 *
 * 结构：页签（在学 / 已学完）→ 课程卡（带进度条）→ 空态 →「加载更多」。
 *
 * <h3>为什么把"已学完"单独一个页签</h3>
 * 在学的课要突出"继续学习"这个动作，已学完的课没有这个动作可做（只能复习）。
 * 混在一个列表里会让两种卡片承载不同的操作，用户每次都要先分辨。
 *
 * <h3>进度条用的是服务端算好的百分比</h3>
 * `progressPercent`（0~100 整数）由后端 `GET /api/learning/my-courses` 返回。
 * 页面**不再自己算** `learned / total`：同一个算法在四端各写一遍，
 * 迟早出现"小程序显示 87%、门户显示 88%"，而且这种差异没人会去查。
 * 除法与取整只发生在服务端一处。
 *
 * <h3>为什么有「加载更多」（这一条是补的，原来会静默截断）</h3>
 * 后端这个接口是**分页**的（每页上限 50），原实现只请求 `pageNo: 1` 就收工：
 * 学习记录超过 50 条的用户，列表和页签计数都会**悄悄少一截**，页面上没有任何提示。
 * 现在改成"第一页 + 按需加载下一页"，并且把"已加载 N / 共 M 条"明确写在列表尾部 ——
 * 数字可以少，但不能让用户以为那就是全部。
 */
import { onPullDownRefresh, onShow } from '@dcloudio/uni-app'
import { computed, reactive, ref } from 'vue'
import { fetchMyLearning } from '@/api/learning'
import CourseCover from '@/components/CourseCover.vue'
import SignInRequired from '@/components/SignInRequired.vue'
import SkeletonCourseCard from '@/components/SkeletonCourseCard.vue'
import { useUserStore } from '@/stores/user'
import { DATE_FORMAT, formatTime, fromNow } from '@/utils/datetime'

const TABS = [
  { key: 'learning', label: '在学' },
  { key: 'finished', label: '已学完' },
] as const

type TabKey = (typeof TABS)[number]['key']

definePage({ style: { enablePullDownRefresh: true } })

const activeTab = ref<TabKey>('learning')
const userStore = useUserStore()

/**
 * 两个页签的数据。
 *
 * <p>用 `reactive` 而不是 `ref`：模板里要写 `overview[t.key].length` 直接取计数，
 * `ref` 的话得处处 `.value`（模板里虽然会自动解包，但 `overview[t.key]` 这种
 * 动态取值会绕开解包，属于典型的"看起来能用、偶尔 undefined"）。
 */
const overview = reactive<LearningOverview>({ learning: [], finished: [] })

/** 加载中：用来区分"还没拉到"与"真的没有课程"，否则会先闪一下空态 */
const loading = ref(true)
const loadFailed = ref(false)

/** 已经加载到第几页（「加载更多」基于它 +1） */
const loadedPage = ref(1)

/** 服务端的总条数（已排除"课程被删除"的记录）；用来如实告诉用户"还有多少没显示" */
const total = ref(0)

/** 是否还有下一页 */
const hasMore = ref(false)

/** 正在加载下一页：挡住连续点击（否则会重复请求同一页并插入重复卡片） */
const loadingMore = ref(false)

/** 已经加载到本地、真实渲染出来的条数（两个页签合计） */
const loadedCount = computed<number>(() => overview.learning.length + overview.finished.length)

const list = computed<LearningItem[]>(() => overview[activeTab.value])

/**
 * 拉我的课程（第一页）。
 *
 * 登录后请求。失败时保留已显示的数据，并给出重试入口。
 */
async function load(): Promise<void> {
  loading.value = true
  loadFailed.value = false
  try {
    const page = await fetchMyLearning(1)
    overview.learning = page.learning
    overview.finished = page.finished
    loadedPage.value = page.pageNo
    total.value = page.total
    hasMore.value = page.hasMore
  }
  catch {
    loadFailed.value = true
  }
  finally {
    loading.value = false
  }
}

/**
 * 加载下一页，**追加**到对应的页签。
 *
 * <p>⚠️ 必须是追加而不是替换：页签计数用的是 `overview[t.key].length`
 * （见下面的模板），追加才能让"计数 = 列表里真的看得到的条数"这个关系一直成立。
 * 换成"每页替换"的话，用户会看到"在学 50"却怎么翻都只有 50 条。
 *
 * <p>顺带按 `courseId` 去重：后端是**内存分页**（offset 切片），两次请求之间
 * 若某门课的状态变了、排序跟着变，同一个 courseId 可能出现在两页里 ——
 * 那时 `v-for` 的 key 会重复，是渲染层面的真问题（不是"多一条"那么轻）。
 */
async function loadMore(): Promise<void> {
  if (loadingMore.value || !hasMore.value) {
    return
  }
  loadingMore.value = true
  try {
    const page = await fetchMyLearning(loadedPage.value + 1)
    const known = new Set([...overview.learning, ...overview.finished].map(item => item.courseId))
    overview.learning.push(...page.learning.filter(item => !known.has(item.courseId)))
    overview.finished.push(...page.finished.filter(item => !known.has(item.courseId)))
    loadedPage.value = page.pageNo
    total.value = page.total
    hasMore.value = page.hasMore
  }
  catch {
    // 失败就停在当前页：按钮还在（hasMore 没变），用户可以再点一次
  }
  finally {
    loadingMore.value = false
  }
}

onShow(() => {
  if (userStore.canViewAccount)
    void load()
})

onPullDownRefresh(async () => {
  if (userStore.canViewAccount)
    await load()
  uni.stopPullDownRefresh()
})

/**
 * 有效期文案。
 *
 * <p>用后端给的 `expired`（按 `expireTime` **实时**判断）而不是自己比较时间：
 * 小程序的设备时间可能不准，用本地时间判断"过没过期"会在时钟偏移的用户那里出错。
 * `expireTime` 为 null 表示永久有效（后端用 `valid_duration <= 0` 表达）。
 */
function expireText(item: LearningItem): string {
  if (item.expired) {
    return '已过期'
  }
  if (!item.expireTime) {
    return '永久有效'
  }
  return `有效期至 ${formatTime(item.expireTime, DATE_FORMAT.date)}`
}

function goCourse(item: LearningItem): void {
  const id = encodeURIComponent(item.courseId)
  const section = item.latestSectionId ? `&sectionId=${encodeURIComponent(item.latestSectionId)}` : ''
  const url = item.expired
    ? `/pages/course/detail?id=${id}`
    : `/pages/learning/study?courseId=${id}${section}`
  uni.navigateTo({ url })
}

/** 去首页找课 —— 空态要给出口，不能只显示"暂无" */
function goFindCourse(): void {
  uni.reLaunch({ url: '/pages/index' })
}
</script>

<template>
  <view class="page">
    <NavBar title="我的学习" />

    <SignInRequired v-if="!userStore.canViewAccount" message="登录后可以查看课程和学习进度。" />
    <template v-else>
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
          :key="item.courseId"
          class="item card"
          hover-class="item--active"
          @click="goCourse(item)"
        >
          <view class="item__cover overflow-hidden">
            <CourseCover :course-id="item.courseId" :src="item.coverUrl" />
          </view>
          <view class="item__body">
            <text class="item__name">{{ item.courseName }}</text>
            <text class="item__sub">{{ expireText(item) }}</text>

            <!-- 进度条：已学完的不显示"还剩多少"，只显示已完成 -->
            <view class="progress">
              <view class="progress__track">
                <view class="progress__fill" :style="{ width: `${item.progressPercent}%` }" />
              </view>
              <text class="progress__text">
                {{ item.learnedSections }}/{{ item.totalSections }} 节 ·
                {{ item.latestLearnTime ? fromNow(item.latestLearnTime) : '未开始' }}
              </text>
            </view>
            <text class="mt-10rpx block text-24rpx font-semibold text-main">
              {{ item.expired ? '查看课程' : activeTab === 'finished' ? '复习课程' : '继续学习' }}
            </text>
          </view>
        </view>
      </view>

      <!-- 首次加载：用课程卡片骨架，不把空列表和加载中混成同一个大空白。 -->
      <view v-else-if="loading" class="list">
        <SkeletonCourseCard v-for="row in 4" :key="row" />
      </view>
      <view v-else-if="loadFailed" class="empty">
        <text class="empty__title">学习记录加载失败</text>
        <view class="empty__btn" @click="load">
          重试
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

      <!--
      列表尾部：还有没拉回来的记录时**明确说出来**并给出出口。
      ⚠️ 判断只看 `hasMore`（不看当前页签有没有内容）：在"已学完"为空、
      而"在学"超过一页时，用户同样需要看到"还有更多"这件事。
    -->
      <view v-if="!loading && hasMore" class="more">
        <text class="more__hint">已加载 {{ loadedCount }} / {{ total }} 条学习记录</text>
        <view class="more__btn" hover-class="more__btn--active" @click="loadMore">
          {{ loadingMore ? '加载中…' : '加载更多' }}
        </view>
      </view>

      <view class="safe-bottom" />
    </template>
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

/* ---- 分页尾巴（"已加载 N / M 条" + 加载更多）---- */
.more {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0 24rpx 24rpx;
}

/* 这一行是"如实说明"，不是装饰：数字被截断时用户必须能看见 */
.more__hint {
  font-size: 22rpx;
  color: var(--color-text-3);
}

.more__btn {
  margin-top: 16rpx;
  padding: 12rpx 48rpx;
  font-size: 26rpx;
  color: var(--color-main);
  border: 1rpx solid var(--color-main);
  border-radius: 40rpx;

  &--active {
    opacity: 0.85;
  }
}
</style>
