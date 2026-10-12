<script setup lang="ts">
import type { CourseBaseInfo, CourseCatalog, CourseTeacher } from '@/api/classDetails'
import type { Id } from '@/api/types'

import { onLoad } from '@dcloudio/uni-app'
/**
 * 课程详情（移植自用户端 `TJ_Project_Protal/src/pages/classDetails/index.vue`，功能做减法）。
 *
 * 保留：封面 / 课程名 / 课程数 · 有效期 · 评分 · 报名人数 / 价格 /
 *       课程介绍（含讲师）/ 课程目录 / 用户评价 / 常见问题 / 免费课报名 / 马上学习。
 * 砍掉（每条都有理由，属于"只减少"）：
 *   - 收藏 / 分享：用户端的收藏只是本地开关（后端没有收藏接口），分享是 H5 专属能力；
 *   - 问答 / 笔记两个 tab：用户端要"登录且已报名"才出现；本项目把问答独立成 `pages/ask`，
 *     课程详情页不再挂这两块互动模块；
 *   - 「猜你喜欢」：用户端是两条写死的演示数据，封面还是站外图片链接，不移植；
 *   - 加入购物车 / 立即购买：**微信支付没有对接**（后端返回的是 H5/PC 支付地址，
 *     小程序内无法完成支付，见迁移规范 §2），所以只提示"请在网页端完成购买"，
 *     既不调下单接口，也不伪造"购买成功"。
 *
 * id 契约：`onLoad` 的 `query.id` 一定是字符串（雪花号），原样透传给接口，绝不 `Number()`。
 */
import { computed, ref } from 'vue'
import { getCourseLearning, signUp } from '@/api/class'
import { getClassDetails, getClassList, getClassTeachers } from '@/api/classDetails'
import EmptyState from '@/components/EmptyState.vue'
import { useUserStore } from '@/stores/user'

import { amountConversion } from '@/utils/tool'

import ClassAbout from './components/ClassAbout.vue'
import ClassCatalogue from './components/ClassCatalogue.vue'
import ClassFaq from './components/ClassFaq.vue'

definePage({
  style: {
    navigationBarTitleText: '课程详情',
  },
})

const userStore = useUserStore()

/** 课程 id：取不到时是空串（请求照发、页面走空状态，与用户端回退口径一致） */
const detailsId = ref<Id>('')

/** 课程基本信息 / 讲师 / 目录 */
const detail = ref<CourseBaseInfo>()
const teachers = ref<CourseTeacher[]>([])
const chapters = ref<CourseCatalog[]>([])
/** 是否已报名：免费课报名成功、或后端说已购（getCourseLearning 返回 data）都为 true */
const isSignUp = ref(false)

// 四个请求各自的 loading：首屏三个数据请求任一未回来就出骨架屏
const detailLoading = ref(false)
const teachersLoading = ref(false)
const chaptersLoading = ref(false)
const learningLoading = ref(false)

/** 课程基本信息：失败时清掉旧数据，页面回到「加载失败」空状态 */
async function loadDetail(): Promise<void> {
  detailLoading.value = true
  try {
    const res = await getClassDetails(detailsId.value)
    detail.value = res?.data
  }
  catch {
    // 错误提示由 request 拦截器统一 toast，这里只保证不白屏
    detail.value = undefined
  }
  finally {
    detailLoading.value = false
  }
}

/** 讲师：用户端会过滤掉 isShow === false 的老师，这里保留原始列表在派生值里过滤 */
async function loadTeachers(): Promise<void> {
  teachersLoading.value = true
  try {
    const res = await getClassTeachers(detailsId.value)
    teachers.value = res?.data ?? []
  }
  catch {
    teachers.value = []
  }
  finally {
    teachersLoading.value = false
  }
}

/** 课程目录（章 / 节 / 测试） */
async function loadChapters(): Promise<void> {
  chaptersLoading.value = true
  try {
    const res = await getClassList(detailsId.value)
    chapters.value = res?.data ?? []
  }
  catch {
    chapters.value = []
  }
  finally {
    chaptersLoading.value = false
  }
}

/**
 * 是否已购：接口返回 `data` 为 null 表示没买。
 *
 * 这里不解包 data 判断，而是看整个响应：响应拦截器对业务错误码是"照常 resolve + toast"，
 * 只解包会把"请求失败"误判成"已购买"（用户端同样如此判断）。
 * 未登录不请求（后端也查不到），直接按未报名处理。
 */
async function loadLearning(): Promise<void> {
  if (!userStore.isLogin()) {
    isSignUp.value = false
    return
  }

  learningLoading.value = true
  try {
    const res = await getCourseLearning(detailsId.value)
    isSignUp.value = res?.code === 200 && Boolean(res.data)
  }
  catch {
    isSignUp.value = false
  }
  finally {
    learningLoading.value = false
  }
}

/** 首屏是否还在加载（任一请求未回来即为 true） */
const loading = computed(
  () =>
    detailLoading.value
    || teachersLoading.value
    || chaptersLoading.value
    || learningLoading.value,
)

// ===== 展示用派生值：接口没回来时一律回退成 0 / 空串，避免渲染出 NaN =====
const hasDetail = computed(() => Boolean(detail.value?.name))
const coverUrl = computed(() => detail.value?.coverUrl ?? '')
const cataTotalNum = computed(() => Number(detail.value?.cataTotalNum) || 0)
const validDuration = computed(() => Number(detail.value?.validDuration) || 0)
const score = computed(() => Number(detail.value?.score) || 0)
const price = computed(() => Number(detail.value?.price) || 0)
const enrollNum = computed(() => Number(detail.value?.enrollNum) || 0)
/** 付费课：用户端用 `price != '0'` 判断，等价写成 price > 0 */
const isPaid = computed(() => price.value > 0)
/** 评分后端是 0~100，展示时除以 10（用户端口径） */
const scoreText = computed(() => (score.value / 10).toFixed(1))
/** 价格单位是分：用 amountConversion 转元（与用户端同一份实现） */
const priceText = computed(() => (isPaid.value ? `￥${amountConversion(price.value)}` : '免费'))
/** 有效期：超过 99 个月视为永久有效（用户端口径） */
const validText = computed(() => (validDuration.value > 99 ? '永久有效' : `${validDuration.value}月`))
/** 用户端不展示的老师：后端 isShow === false（未返回按展示处理） */
const visibleTeachers = computed(() => teachers.value.filter(item => item.isShow !== false))

/** 顶部 tab：用户端登录且已报名时还会多出「问答 / 笔记」，本项目把问答独立成 `pages/ask` */
const tabs = [{ name: '课程介绍' }, { name: '课程目录' }, { name: '用户评价' }]
/** 当前 tab 下标（u-tabs 用下标定位） */
const activeTab = ref(0)

/** 常见问题：用户端就是写死的静态文案，一字未改 */
const faqData = [
  { ask: '如何查看已购课程？', answer: '请用购课账号登录，点击【我的学习】进入。' },
  { ask: '课程购买后可以更换吗？', answer: '如需更换课程请咨询客服为您确认是否可以更换。' },
  { ask: '无法登录怎么办？', answer: '请更换不同浏览器。' },
  { ask: '课程过期了怎么办？', answer: '课程过期无法观看了哦，请在有效期内进行观看课程。' },
]

/** tab 切换 */
function changeTab(index: number): void {
  activeTab.value = index
}

/** 未登录时弹确认框引导登录；返回 false 表示流程中断（文案与用户端一致） */
function validation(): boolean {
  if (userStore.isLogin())
    return true

  uni.showModal({
    title: '确认登录',
    content: '您还没有登录 请先去登录',
    confirmText: '登录购买',
    cancelText: '继续浏览',
    success: (res) => {
      if (res.confirm)
        uni.navigateTo({ url: '/pages/login/index' })
    },
  })
  return false
}

/**
 * 加入购物车 / 立即购买：本项目**没有移植**购物车与结算 / 支付页面
 * （微信支付需要商户号，后端返回的 H5 支付链接在小程序内用不了）。
 * 所以只给一句明确提示：不调下单接口、不伪造成功。
 */
function buyTips(): void {
  uni.showToast({ title: '小程序端暂不支持购买，请在网页端完成购买', icon: 'none' })
}

/** 免费课报名：真实接口；成功后置为已报名，按钮变成「马上学习」（无支付环节） */
async function signUpHandle(): Promise<void> {
  if (!validation())
    return

  try {
    const res = await signUp(detailsId.value)
    if (res?.code === 200) {
      uni.showToast({ title: '报名成功', icon: 'none' })
      isSignUp.value = true
    }
  }
  catch {
    // 拦截器已统一提示
  }
}

/** 马上学习：去学习页（目录 + 笔记 + 练习） */
function goLearning(): void {
  uni.navigateTo({ url: `/pages/learning/index?id=${String(detailsId.value)}` })
}

onLoad((query) => {
  const params = (query ?? {}) as Record<string, unknown>
  // id 是雪花号字符串：原样保留（Number() 会截断，请求会打到不存在的课程上）
  detailsId.value = typeof params.id === 'string' ? params.id : ''

  // 详情 / 讲师 / 目录没有依赖关系，直接并发；是否已购要登录后才查
  void loadDetail()
  void loadTeachers()
  void loadChapters()
  void loadLearning()
})
</script>

<template>
  <view class="page-wrap">
    <!-- 顶部：封面 + 基础信息 + 价格与操作 -->
    <view class="page-card">
      <!-- 加载中：灰块占位，避免首屏空白 -->
      <template v-if="loading && !hasDetail">
        <view class="h-160px w-full rounded-8px bg-surface-2" />
        <view class="mt-10px h-20px w-1/2 rounded-4px bg-surface-2" />
        <view class="mt-10px h-20px w-1/3 rounded-4px bg-surface-2" />
      </template>

      <template v-else-if="hasDetail">
        <image
          v-if="coverUrl"
          :src="coverUrl"
          class="h-160px w-full rounded-8px bg-surface-2"
          mode="aspectFill"
        />

        <text class="mt-10px block ft-18 ft-wt-600">{{ detail?.name }}</text>

        <!-- 课程数 / 有效期 / 评分 / 报名人数：字段口径与用户端一致 -->
        <view class="mt-10px fx-al-ct">
          <view class="mr-20px fx-fd-col">
            <text class="ft-12 ft-cl-des">课程数</text>
            <text class="ft-14 ft-wt-600">{{ cataTotalNum }}节</text>
          </view>
          <view class="mr-20px fx-fd-col">
            <text class="ft-12 ft-cl-des">有效期</text>
            <text class="ft-14 ft-wt-600">{{ validText }}</text>
          </view>
          <view class="mr-20px fx-fd-col">
            <text class="ft-12 ft-cl-des">评分</text>
            <text class="ft-14 ft-wt-600">{{ scoreText }}</text>
          </view>
          <view class="fx-fd-col">
            <text class="ft-12 ft-cl-des">报名人数</text>
            <text class="ft-14 ft-wt-600">{{ enrollNum }}</text>
          </view>
        </view>

        <view class="mt-10px divider-b pd-bt-10 fx-al-ct fx-sb">
          <view class="fx-fd-col">
            <text class="ft-20 ft-wt-600 text-danger">{{ priceText }}</text>
            <text v-if="isPaid" class="ft-12 ft-cl-des">课前随时退 · 售后有保障</text>
          </view>

          <view class="fx-al-ct">
            <template v-if="!isSignUp">
              <u-button
                v-if="isPaid"
                class="mr-10px"
                type="error"
                size="small"
                :plain="true"
                text="加入购物车"
                @click="buyTips"
              />
              <u-button
                type="error"
                size="small"
                :text="isPaid ? '立即购买' : '立即报名'"
                @click="isPaid ? buyTips() : signUpHandle()"
              />
            </template>
            <u-button v-else type="error" size="small" text="马上学习" @click="goLearning" />
          </view>
        </view>
      </template>

      <!-- 详情拿不到（课程不存在 / 后端不可用）：给空状态而不是白屏 -->
      <EmptyState v-else desc="课程信息加载失败，请稍后重试～" />
    </view>

    <!-- 课程介绍 / 课程目录 / 用户评价 -->
    <view class="page-card">
      <u-tabs :list="tabs" :current="activeTab" @change="changeTab" />

      <view v-show="activeTab === 0" class="pd-tp-10">
        <ClassAbout :data="detail" :teachers="visibleTeachers" />
      </view>

      <view v-show="activeTab === 1" class="pd-tp-10">
        <ClassCatalogue
          :id="detailsId"
          :data="chapters"
          :is-sign-up="isSignUp"
          :loading="chaptersLoading"
        />
      </view>

      <!-- 用户评价：用户端就是固定文案，这里保持同样的空状态 -->
      <view v-show="activeTab === 2">
        <EmptyState desc="暂无数据！" />
      </view>
    </view>

    <!-- 常见问题（静态文案，与用户端一致） -->
    <ClassFaq :data="faqData" />
  </view>
</template>
