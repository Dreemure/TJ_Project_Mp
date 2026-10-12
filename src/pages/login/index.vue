<script setup lang="ts">
/**
 * 登录（迁移自 `TJ_Project_Protal/src/pages/login/index.vue`）。
 *
 * 结构：白色登录卡片 + 「账号登录 / 短信登录」两态切换（H5 的第三态「注册」见下）。
 *
 * 与 H5 的差异（只减少，不新增）：
 *   1. **注册流程砍掉**：H5 有「账号密码 / 短信验证码 / 注册」三态，端上只保留前两态 ——
 *      注册需要短信通道与运营配置，按迁移约定统一去**网页端**完成（卡片底部保留一行说明文案）；
 *   2. H5 左侧的全屏背景视频不迁移：小程序里没有等价的自动播放能力，卡片改为常规文档流；
 *   3. SEO（usePageSeo）不迁移：小程序没有 URL 与搜索引擎收录（见迁移规范 §2）；
 *   4. 回跳逻辑上移到本页：两个登录子组件只负责拿到 token 并写 store，然后 `emit('success')`，
 *      由这里统一「拉用户信息 → 回跳」，避免两处重复（H5 是两个组件各写一份）。
 */
import { onLoad } from '@dcloudio/uni-app'
import { ref } from 'vue'

import { getUserInfo } from '@/api/user'
import { useUserStore } from '@/stores/user'

import LoginPass from './components/LoginPass.vue'
import LoginPhone from './components/LoginPhone.vue'

definePage({
  style: {
    navigationBarTitleText: '登录',
  },
})

/** 登录方式：H5 的第三态「注册」按迁移约定砍掉（注册在网页端完成） */
type LoginAct = 'pass' | 'phone'

const userStore = useUserStore()

/** 当前登录方式 */
const act = ref<LoginAct>('pass')

/** 登录成功后的回跳地址（`redirect` 查询参数） */
const redirect = ref('')

function changeLoginType(type: LoginAct): void {
  act.value = type
}

/** `redirect` 可能被 encodeURIComponent 过（见 `utils/request.ts` 的 goLogin），这里解回来 */
function safeDecode(value?: string): string {
  if (!value)
    return ''
  try {
    return decodeURIComponent(value)
  }
  catch {
    // 没编码过的值直接原样使用
    return value
  }
}

onLoad((query) => {
  const raw = query?.redirect
  redirect.value = safeDecode(typeof raw === 'string' ? raw : '')
})

/**
 * 回跳。
 *
 * 有 `redirect` 时用 `reLaunch`：它既能打开 tab 页（`navigateTo` 不行），
 * 又会清掉页面栈 —— 登录页是被 `reLaunch` 推进来的，回跳后不该再退得回登录页。
 * 没有 `redirect`（用户从「我的」点「去登录」进来）时退回上一页。
 */
function backAfterLogin(): void {
  if (redirect.value) {
    uni.reLaunch({ url: redirect.value })
    return
  }
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
    return
  }
  // 直接把登录页当入口打开时兜底回「我的」，避免停留在登录页
  uni.reLaunch({ url: '/pages/personal/index' })
}

/** 登录成功：补齐用户信息后回跳（用户信息拉取失败不阻塞登录，我的页会按 token 再补拉一次） */
async function onLoginSuccess(): Promise<void> {
  try {
    const info = await getUserInfo()
    if (info?.code === 200 && info.data) {
      userStore.setUserInfo(info.data)
    }
  }
  catch {
    // 拦截器已统一 toast
  }
  backAfterLogin()
}
</script>

<template>
  <view class="page-wrap">
    <!-- 卡片自己给内边距（不用 page-card 的固定 12px，表单需要更宽松的留白） -->
    <view class="card mt-28px p-20px">
      <!-- 登录方式切换（H5 的「注册」态已砍掉，所以只剩两个 tab） -->
      <view class="flex text-center ft-16 text-ink-3">
        <view class="fx-1" @click="changeLoginType('pass')">
          <text :class="act === 'pass' ? 'ft-wt-600 text-ink' : ''">账号登录</text>
          <view v-if="act === 'pass'" class="mx-auto mt-4px h-4px w-33px rounded-4px bg-main" />
        </view>
        <view class="fx-1" @click="changeLoginType('phone')">
          <text :class="act === 'phone' ? 'ft-wt-600 text-ink' : ''">短信登录</text>
          <view v-if="act === 'phone'" class="mx-auto mt-4px h-4px w-33px rounded-4px bg-main" />
        </view>
      </view>

      <!-- 账号密码登录 -->
      <LoginPass v-if="act === 'pass'" @success="onLoginSuccess" />
      <!-- 手机号验证码登录 -->
      <LoginPhone v-else @success="onLoginSuccess" />

      <!--
        注册入口：H5 这里有一个「去注册」链接（跳它自己的注册态）。
        小程序端注册与找回密码统一在网页端完成，所以这里只留一行说明，不放死链接。
      -->
      <view class="mt-20px text-center ft-12 text-ink-3">
        注册与找回密码请在网页端完成
      </view>
    </view>
  </view>
</template>
