<script setup lang="ts">
/**
 * 个人中心（我的，tab 页）。
 *
 * 迁移自 H5 的 `TJ_Project_Protal/src/pages/personal.vue` + `pages/personal/components/LeftNav.vue`：
 *   - H5 是「左侧导航 + 右侧子路由」的两栏布局（PC 端），小程序端按移动端惯例改成
 *     「用户信息头部 + 功能入口列表」，入口集合与 H5 的 LeftNav 一致（只保留本次实现的 5 个）；
 *   - 砍掉的入口（H5 有、端上按迁移约定不做）：我的考试、我的积分、我的收藏
 *     （见 `docs/migration-conventions.md` §5 的「明确不做」清单）。
 *
 * 未登录时头部换成「去登录」，点功能入口也统一先提示登录再跳登录页。
 */
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'

import { getUserInfo, userLogout } from '@/api/user'
import { useUserStore } from '@/stores/user'

definePage({
  style: {
    navigationBarTitleText: '我的',
  },
})

/** 功能入口：与 H5 LeftNav 的文案一致（图标用 uView 内置图标名） */
const entries = [
  { title: '我的课程', icon: 'bookmark', url: '/pages/personal/myClass' },
  { title: '我的优惠券', icon: 'coupon', url: '/pages/personal/myCoupon' },
  { title: '我的订单', icon: 'order', url: '/pages/personal/myOrder' },
  { title: '我的消息', icon: 'bell', url: '/pages/personal/myMessage' },
  { title: '设置', icon: 'setting', url: '/pages/personal/mySet' },
]

const userStore = useUserStore()

/** 刷新用户信息中（只用于头部，不影响入口可用性） */
const loading = ref(false)

/** token 存在即视为已登录（与 store 的 isLogin 判据一致） */
const logged = computed(() => userStore.token !== '')
/** 昵称兜底顺序与 H5 一致：name → username → 学员 */
const displayName = computed(() => userStore.userInfo.name || userStore.userInfo.username || '学员')
const avatar = computed(() => userStore.userInfo.icon ?? '')
const cellPhone = computed(() => userStore.userInfo.cellPhone ?? '')

/** 拉一次用户信息；后端不可用时保持 store 里的旧值，不白屏 */
async function loadUserInfo(): Promise<void> {
  if (!logged.value)
    return

  loading.value = true
  try {
    const res = await getUserInfo()
    if (res?.code === 200 && res.data) {
      userStore.setUserInfo(res.data)
    }
  }
  catch {
    // 拦截器已统一 toast：登录态失效时它会把用户引导到登录页
  }
  finally {
    loading.value = false
  }
}

onShow(() => {
  // 从登录页返回、或在设置页改完资料回来，都要看到最新的头像与昵称
  void loadUserInfo()
})

function goLogin(): void {
  uni.navigateTo({ url: '/pages/login/index' })
}

/** 需要登录的入口在这里统一拦一次，避免每个子页面各自处理未登录态 */
function goEntry(url: string): void {
  if (!logged.value) {
    uni.showToast({ title: '请先登录', icon: 'none' })
    goLogin()
    return
  }
  uni.navigateTo({ url })
}

/**
 * 退出登录：接口失败也要清掉本地登录态，否则用户会「退不出去」
 * （与 H5 的 LeftNav 一致）。
 */
async function doLogout(): Promise<void> {
  try {
    await userLogout()
  }
  catch {
    // 拦截器已统一 toast，这里继续走本地登出
  }
  userStore.logout()
  uni.showToast({ title: '已退出登录', icon: 'none' })
}

function logout(): void {
  uni.showModal({
    title: '退出登录',
    content: '确定要退出当前账号吗？',
    success: (res) => {
      if (res.confirm)
        void doLogout()
    },
  })
}
</script>

<template>
  <view class="page-wrap">
    <!-- 用户信息头部 -->
    <view class="page-card fx-al-ct">
      <u-avatar :src="avatar" :text="displayName" size="large" />
      <view class="ml-12px min-w-0 flex-1">
        <template v-if="logged">
          <view class="text-ellipsis-1 ft-18 ft-wt-600">
            {{ displayName }}
          </view>
          <view class="ft-12 text-ink-3">
            <text v-if="cellPhone">{{ cellPhone }}</text>
            <text v-else>未绑定手机号</text>
          </view>
        </template>
        <template v-else>
          <view class="ft-16 text-ink-3">
            登录后可查看课程、订单与消息
          </view>
          <u-button
            class="mt-8px"
            type="primary"
            size="mini"
            shape="circle"
            text="去登录"
            @click="goLogin"
          />
        </template>
      </view>
    </view>

    <!-- 功能入口：用 `card`（不带内边距）让 u-cell-item 自己撑满整行 -->
    <view class="card mb-10px overflow-hidden">
      <u-cell-item
        v-for="item in entries"
        :key="item.url"
        :title="item.title"
        :icon="item.icon"
        :arrow="true"
        @click="goEntry(item.url)"
      />
    </view>

    <!-- 退出登录：未登录时不展示 -->
    <view v-if="logged" class="mt-20px px-12px">
      <u-button type="error" shape="circle" plain text="退出登录" @click="logout" />
    </view>
  </view>
</template>
