<script setup lang="ts">
import type { CategoryBasicDTO, CourseVO } from '@/api/class'
import type { CategoryNode, Id } from '@/api/types'

import { onLoad, onShow } from '@dcloudio/uni-app'
/**
 * 首页（移植自用户端 `TJ_Project_Protal/src/pages/main/index.vue`，功能做减法）。
 *
 * 保留：搜索入口 / 轮播 / 课程分类入口 / 我的兴趣 / 新课推荐 / 精品好课 / 精品新课。
 * 砍掉（属于"只减少"，每条都有理由）：
 *   - 分类侧栏的悬浮二三级面板：小程序没有 hover，二级分类直接平铺在分类入口里；
 *   - 广告位、右下角优惠券与「回到顶部」悬浮：本地切图没有移植，优惠券中心页本项目不做；
 *   - 兴趣模块的「讲师大图 + 该兴趣下的课程列表」面板：它靠 hover 切换课程，
 *     小程序端收敛成「兴趣标签」，点标签去搜索页看该兴趣下的课程（分类 id 口径不变）。
 *
 * 平台差异（与迁移规范 §2 / §4 一致）：
 *   - 用户端用 vue-hooks-plus 的 useRequest，小程序端**没有这个依赖**：
 *     统一用 ref + async 函数 + try/catch/finally 管 loading；
 *   - 轮播用 uview-pro 的 `u-swiper`（用户端是 PrimeVue Carousel）；
 *     图片取自推荐接口返回的课程封面（不新造远程外链），拿不到数据时走空状态；
 *   - 用户端的滚动监听 / 回到顶部依赖 `window`，小程序端没有，一并不做。
 */
import { computed, ref } from 'vue'
import { getClassCategorys, getInterests, getRecommendClassList, setInterests } from '@/api/class'
import CourseCard from '@/components/CourseCard.vue'

import EmptyState from '@/components/EmptyState.vue'
import ListSkeleton from '@/components/ListSkeleton.vue'
import SectionTitle from '@/components/SectionTitle.vue'
import { useUserStore } from '@/stores/user'

import CategoryEntries from './components/CategoryEntries.vue'
import InterestPicker from './components/InterestPicker.vue'

definePage({
  style: {
    navigationBarTitleText: '天机学堂',
  },
})

const userStore = useUserStore()

// ===== 分类 / 推荐位 / 兴趣三份首屏数据 =====

/** 课程分类树（一级分类，children 是二级分类） */
const categorys = ref<CategoryNode[]>([])
const categoryLoading = ref(false)

/** 新课推荐（推荐接口 type=free，与用户端取数口径一致） */
const freeClassData = ref<CourseVO[]>([])
/** 精品好课（type=best） */
const goodClassData = ref<CourseVO[]>([])
/** 精品新课（type=new） */
const newClassData = ref<CourseVO[]>([])
/** 三个推荐位是否还在请求（任一未回来就一起出骨架屏，与用户端一致） */
const recommendLoading = ref(false)

/** 我的兴趣（二级分类，接口只返回 id / name / parentId） */
const interests = ref<CategoryBasicDTO[]>([])
/** 兴趣是否真的请求回来过：只有成功回来才参与「没选过兴趣就自动弹窗」的判断 */
const interestLoaded = ref(false)
/** 兴趣设置弹窗 */
const interestVisible = ref(false)
/** 弹窗里待保存的兴趣 id */
const interestCatch = ref<Id[]>([])
/** 自动弹窗只弹一次（用户端是 onMounted 只跑一次，小程序端要自己防重） */
let autoOpened = false
/** 上一次 onShow 的登录态：只在登录态变化时重拉兴趣，避免每次切 tab 都发请求 */
let lastLoginState = false

/**
 * 轮播数据。
 *
 * 用户端用的是三张本地切图（banner1~3.jpg），这些切图没有移植到小程序端，
 * 所以改用推荐位（精品好课）返回的**真实课程封面**：既不新造外链，也不留空轮播。
 */
const banners = computed(() =>
  goodClassData.value
    .filter(item => Boolean(item.coverUrl))
    .map(item => ({ image: String(item.coverUrl), title: item.name })),
)

/** 分类树：失败时保持空数组，分类入口走「暂无课程分类」空状态 */
async function loadCategorys(): Promise<void> {
  categoryLoading.value = true
  try {
    const res = await getClassCategorys()
    categorys.value = res?.data ?? []
  }
  catch {
    // 错误提示由 request 拦截器统一 toast，这里只保证不白屏
    categorys.value = []
  }
  finally {
    categoryLoading.value = false
    autoOpenInterest()
  }
}

/** 单个推荐位：失败按空数组处理，一个接口挂掉不拖垮另外两个区块 */
async function fetchRecommend(type: string): Promise<CourseVO[]> {
  try {
    const res = await getRecommendClassList(type)
    return res?.data ?? []
  }
  catch {
    return []
  }
}

/** 三个推荐位并发请求（用户端也是三个独立请求） */
async function loadRecommends(): Promise<void> {
  recommendLoading.value = true
  try {
    const [free, best, newer] = await Promise.all([
      fetchRecommend('free'),
      fetchRecommend('best'),
      fetchRecommend('new'),
    ])
    freeClassData.value = free
    goodClassData.value = best
    newClassData.value = newer
  }
  finally {
    recommendLoading.value = false
  }
}

/** 我的兴趣：未登录直接清空（用户端同样只在登录后拉取） */
async function loadInterests(): Promise<void> {
  if (!userStore.isLogin()) {
    interests.value = []
    interestCatch.value = []
    interestLoaded.value = false
    return
  }

  try {
    const res = await getInterests()
    interests.value = res?.data ?? []
    // 已保存的兴趣作为弹窗的初始选中值
    interestCatch.value = interests.value.map(item => item.id)
    interestLoaded.value = true
  }
  catch {
    interests.value = []
    interestCatch.value = []
    interestLoaded.value = false
  }
}

/**
 * 打开「修改兴趣」弹窗。
 *
 * 每次打开都用已保存的兴趣重置选中态，避免上一次没保存的选择串到这一次。
 */
function openInterest(): void {
  interestCatch.value = interests.value.map(item => item.id)
  interestVisible.value = true
}

/** 弹窗里的选择结果（InterestPicker 每次点选都会抛上来） */
function onInterestList(ids: Id[]): void {
  interestCatch.value = ids
}

/**
 * 用户端行为：登录且**还没选过兴趣**时，进首页自动弹一次设置兴趣弹窗。
 *
 * 三个条件缺一不可（与用户端一致）：登录、兴趣请求真的回来过、分类数据已经到手
 * （弹窗内容要用分类）；后端不可用时不弹空弹窗。
 */
function autoOpenInterest(): void {
  if (autoOpened || interestVisible.value)
    return
  if (!userStore.isLogin() || !interestLoaded.value)
    return
  if (interests.value.length > 0 || categorys.value.length === 0)
    return
  autoOpened = true
  interestCatch.value = []
  interestVisible.value = true
}

/**
 * 保存兴趣。
 *
 * 后端只收一个兴趣 id 数组（query 参数 List<Long>），空数组表示清空 —— 但用户端点保存时
 * 要求至少选一个，这里保持同样的校验与文案。
 */
async function saveInterest(): Promise<void> {
  if (interestCatch.value.length === 0) {
    uni.showToast({ title: '您还没有选择兴趣，请先选择兴趣后再保存！', icon: 'none' })
    return
  }

  try {
    const res = await setInterests(interestCatch.value)
    // 失败文案由拦截器统一提示，这里不重复弹
    if (res?.code !== 200)
      return
    uni.showToast({ title: '兴趣保存成功！', icon: 'none' })
    interestVisible.value = false
    await loadInterests()
  }
  catch {
    // 拦截器已统一提示
  }
}

/** 搜索入口：搜索页不是 tab 页，用 navigateTo */
function goSearch(): void {
  uni.navigateTo({ url: '/pages/classSearch/index' })
}

/** 兴趣标签：去搜索页看该二级分类下的课程（type 口径与分类入口一致） */
function goInterest(id: Id): void {
  uni.navigateTo({ url: `/pages/classSearch/index?type=categoryIdLv2&id=${String(id)}` })
}

onLoad(() => {
  // 分类与三个推荐位没有依赖关系，直接并发（用户端同样是首屏自动执行）
  void loadCategorys()
  void loadRecommends()
})

onShow(() => {
  // tab 页会被反复 onShow；只在登录态发生变化（登录 / 退出）时重拉兴趣，
  // 既不漏刷新，也不会每次切 tab 都白发一次请求
  const isLogin = userStore.isLogin()
  if (isLogin === lastLoginState)
    return
  lastLoginState = isLogin
  void loadInterests().then(autoOpenInterest)
})
</script>

<template>
  <view class="page-wrap">
    <!-- 搜索入口：用户端是头部搜索框，小程序端收敛成首页顶部一个可点区域 -->
    <view class="page-card fx-al-ct" @click="goSearch">
      <u-icon name="search" size="18" color="#80878c" />
      <text class="ml-8px ft-14 ft-cl-des">搜索课程</text>
    </view>

    <!-- 轮播：图片来自推荐位课程封面 -->
    <view class="marg-bt-10">
      <u-swiper v-if="banners.length > 0" :list="banners" :title="true" height="300" />
      <view v-else-if="recommendLoading" class="h-150px w-full rounded-8px bg-surface-2" />
      <view v-else class="page-card">
        <EmptyState desc="暂无推荐课程" />
      </view>
    </view>

    <!-- 课程分类入口 -->
    <view class="marg-bt-10">
      <CategoryEntries :data="categorys" :loading="categoryLoading" />
    </view>

    <!-- 我的兴趣：登录且选过兴趣才展示（与用户端一致） -->
    <view v-if="interests.length > 0" class="page-card marg-bt-10">
      <view class="fx-al-ct fx-sb">
        <text class="ft-16 ft-wt-600">我的兴趣</text>
        <text class="ft-12 ft-cl-main" @click="openInterest">修改兴趣</text>
      </view>

      <view class="mt-10px fx-wp">
        <text
          v-for="item in interests"
          :key="String(item.id)"
          class="marg-bt-10 marg-rt-10 rounded-16px bg-surface-5 px-12px py-4px ft-12 ft-cl-2"
          @click="goInterest(item.id)"
        >
          {{ item.name }}
        </text>
      </view>
    </view>

    <!-- 新课推荐（推荐位 free） -->
    <view class="page-card marg-bt-10">
      <SectionTitle title="新课推荐" />
      <ListSkeleton v-if="recommendLoading" :count="2" />
      <template v-else>
        <CourseCard v-for="item in freeClassData" :key="String(item.id)" class="marg-bt-10" :data="item" />
        <EmptyState v-if="freeClassData.length === 0" />
      </template>
    </view>

    <!-- 精品好课（推荐位 best） -->
    <view class="page-card marg-bt-10">
      <SectionTitle title="精品好课" />
      <ListSkeleton v-if="recommendLoading" :count="2" />
      <template v-else>
        <CourseCard v-for="item in goodClassData" :key="String(item.id)" class="marg-bt-10" :data="item" />
        <EmptyState v-if="goodClassData.length === 0" />
      </template>
    </view>

    <!-- 精品新课（推荐位 new） -->
    <view class="page-card">
      <SectionTitle title="精品新课" />
      <ListSkeleton v-if="recommendLoading" :count="2" />
      <template v-else>
        <CourseCard v-for="item in newClassData" :key="String(item.id)" class="marg-bt-10" :data="item" />
        <EmptyState v-if="newClassData.length === 0" />
      </template>
    </view>

    <!-- 设置学习兴趣弹窗（内容与用户端弹窗一致） -->
    <u-popup
      v-model="interestVisible"
      mode="bottom"
      :border-radius="16"
      :safe-area-inset-bottom="true"
    >
      <view class="p-12px">
        <view class="fx-al-ct fx-sb divider-b pd-bt-10">
          <view class="fx-fd-col">
            <text class="ft-16 ft-wt-600">设置学习兴趣</text>
            <text class="ft-12 ft-cl-des">打造你的专属在线学习平台</text>
          </view>
          <view class="fx-al-ct">
            <text class="mr-10px ft-14 ft-cl-des" @click="interestVisible = false">下次再选</text>
            <u-button type="primary" size="small" text="保存" @click="saveInterest" />
          </view>
        </view>

        <InterestPicker
          :data="categorys"
          :init-value="interestCatch"
          @set-interest-list="onInterestList"
        />
      </view>
    </u-popup>
  </view>
</template>
