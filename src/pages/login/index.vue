<script setup lang="ts">
import type { LoginResult, PhoneAuthEvent } from '@/api/auth'

/**
 * 登录页（微信一键登录 / 手机号一键登录）。
 *
 * <h3>两种登录方式在微信侧的区别（这是本页最容易做错的地方）</h3>
 * <table>
 *   <tr><th></th><th>微信一键登录</th><th>手机号一键登录</th></tr>
 *   <tr><td>用户动作</td><td>点普通按钮</td><td>点 `open-type="getPhoneNumber"` 的按钮</td></tr>
 *   <tr><td>前端拿到</td><td>`wx.login()` 的 code</td><td>getPhoneNumber 回调的 code</td></tr>
 *   <tr><td>服务端拿到</td><td>openid</td><td>手机号（并按手机号关联老账号）</td></tr>
 *   <tr><td>接口</td><td>`POST /api/auth/wx-login`</td><td>`POST /api/auth/phone-login`</td></tr>
 * </table>
 *
 * <p>⚠️ **手机号必须用 `<button open-type="getPhoneNumber">`**，不能用普通按钮配 `@click`——
 * 微信要求"授权手机号"这个动作由按钮的 open-type 触发，普通调用拿不到 code。
 *
 * <p>⚠️ 手机号登录**不需要**再调一次 `wx.login()`：后端只用那一个 phoneCode
 * 去换手机号。少一个 code 就少一个失败点（老实现要传两个 code，是 Java 侧的契约）。
 *
 * <h3>服务端状态</h3>
 * 两个端点都已就绪，且 back-end 会**自己签发 token**（HS256，`iss=tj-mp-server`）——
 * 与 Java 侧签发的 token 互不认可。服务端没配微信凭据时
 * （`WX_MINIAPP_APPID` / `WX_MINIAPP_SECRET` 为空）会返回 **503 + 一句说明缺什么的 msg**，
 * 本页把它原样提示出来，不做假成功。
 */
import { computed, ref } from 'vue'
import {
  extractPhoneCode,
  getWxCode,
  phoneLogin,
  wxLogin,
} from '@/api/auth'
import { toUserInfo } from '@/api/user'
import { useUserStore } from '@/stores/user'

const userStore = useUserStore()

/** 是否正在登录（两个按钮共用，防止并发点击） */
const loading = ref(false)

/** 当前进行中的方式，用于按钮文案 */
const pending = ref<'wx' | 'phone' | ''>('')

/** 已勾选的用户协议；未勾选不允许登录 */
const agreed = ref(false)

const canSubmit = computed(() => agreed.value && !loading.value)

/** 进入登录页前若已有 token，直接回首页（避免重复登录） */
const alreadyLogged = computed(() => userStore.isLoggedIn)

/** 统一的"未勾选协议"提示 */
function requireAgree(): boolean {
  if (agreed.value) {
    return true
  }
  uni.showToast({ title: '请先阅读并同意用户协议', icon: 'none' })
  return false
}

/**
 * 登录成功后的收尾：存**一对**令牌 + 存账号信息 + 回上一页。
 *
 * <p>⚠️ 这里**不再**多打一次 `/api/auth/me`：登录响应里已经带了完整的账号信息
 * （`userInfo`），再拉一次就是白多一个往返。需要"重新拉最新资料"的场景
 * （例如「我的」页每次显示时刷新）走 `getCurrentUser()`。
 *
 * <p>⚠️ `refreshToken` 必须一起存：只存 access token 的话，30 分钟后所有请求
 * 会因为没有东西可刷新而直接跳登录页 —— 用户会以为"这个 App 老是掉线"。
 * 后端在 Redis 不可用时会把 `refreshToken` 返回成 `null`（照常登录、只是不能续期），
 * 这里如实按 null 存，不编造。
 */
function afterLogin(result: LoginResult): void {
  userStore.setTokens(result.token, result.refreshToken)
  userStore.setUserInfo(toUserInfo(result.userInfo))

  uni.showToast({ title: '登录成功', icon: 'success' })
  setTimeout(() => {
    // 有上一页就返回，否则回首页
    const pages = getCurrentPages()
    if (pages.length > 1) {
      uni.navigateBack()
    }
    else {
      uni.switchTab({ url: '/pages/index' })
    }
  }, 600)
}

/** 统一的失败处理：把可读原因提示出来（后端的 msg 就是给用户看的） */
function handleError(e: unknown): void {
  const message = e instanceof Error ? e.message : '登录失败，请重试'
  uni.showToast({ title: message, icon: 'none', duration: 2500 })
}

/** 微信一键登录：只取 wx.login 的 code */
async function handleWxLogin(): Promise<void> {
  if (!requireAgree() || loading.value) {
    return
  }
  loading.value = true
  pending.value = 'wx'
  try {
    const code = await getWxCode()
    afterLogin(await wxLogin({ code }))
  }
  catch (e) {
    handleError(e)
  }
  finally {
    loading.value = false
    pending.value = ''
  }
}

/**
 * 手机号一键登录：只需要 getPhoneNumber 回调里的 code。
 *
 * <p>注意入参是 `getPhoneNumber` 的**回调事件**，不是普通点击事件 ——
 * 手机号 code 就在 `event.detail.code` 里。
 */
async function handlePhoneLogin(event: PhoneAuthEvent): Promise<void> {
  if (!requireAgree()) {
    return
  }
  if (loading.value) {
    return
  }

  loading.value = true
  pending.value = 'phone'
  try {
    // 用户拒绝授权时这里会抛，提示"需要授权手机号才能登录"
    const phoneCode = extractPhoneCode(event)
    afterLogin(await phoneLogin({ code: phoneCode }))
  }
  catch (e) {
    handleError(e)
  }
  finally {
    loading.value = false
    pending.value = ''
  }
}

function goHome(): void {
  uni.switchTab({ url: '/pages/index' })
}
</script>

<template>
  <view class="page login">
    <NavBar :show-back="false" :transparent="true" title="" />

    <!-- 品牌区 -->
    <view class="brand">
      <view class="brand__logo">
        <text class="brand__logo-text">天</text>
      </view>
      <text class="brand__name">天机学堂</text>
      <text class="brand__slogan">IT 职业教育 · 让学习更简单</text>
    </view>

    <!-- 已登录时直接给出口，避免用户困惑"我已经登录了还让我登" -->
    <view v-if="alreadyLogged" class="logged">
      <text class="logged__tip">你已登录</text>
      <view class="btn btn--primary" hover-class="btn--active" @click="goHome">
        进入首页
      </view>
    </view>

    <template v-else>
      <!-- 登录按钮区 -->
      <view class="actions">
        <!--
          微信一键登录：普通按钮 + @click。
          它拿不到手机号，但服务端能用 openid 定位/新建小程序账号
          （`POST /api/auth/wx-login`，首次登录自动建 `mp_account`）。
          ⚠️ 这类账号**没有手机号**，也就无法按手机号关联到 Java 侧的老账号
          （`linked=false`）—— 这是产品层面的已知边界，不是故障。
        -->
        <button
          class="btn btn--wx"
          hover-class="btn--active"
          :disabled="!canSubmit"
          @click="handleWxLogin"
        >
          <view class="btn__icon btn__icon--wx" />
          <text>{{ pending === 'wx' ? '登录中…' : '微信一键登录' }}</text>
        </button>

        <!--
          手机号一键登录：**必须**带 open-type="getPhoneNumber"。
          用普通按钮 + @click 是拿不到 phoneCode 的 —— 微信要求授权动作由按钮触发。
          @getphonenumber 只在用户点了"允许"后带回 code。
        -->
        <button
          class="btn btn--phone"
          hover-class="btn--active"
          open-type="getPhoneNumber"
          :disabled="!canSubmit"
          @getphonenumber="handlePhoneLogin"
        >
          <view class="btn__icon btn__icon--phone" />
          <text>{{ pending === 'phone' ? '登录中…' : '手机号一键登录' }}</text>
        </button>

        <!-- 协议勾选：未勾选时按钮不可用，而不是点了才提示（少一次无效点击） -->
        <view class="agree" @click="agreed = !agreed">
          <view class="agree__box" :class="{ 'agree__box--on': agreed }">
            <view v-if="agreed" class="agree__tick" />
          </view>
          <text class="agree__text">
            我已阅读并同意
            <text class="agree__link">《用户协议》</text>
            和
            <text class="agree__link">《隐私政策》</text>
          </text>
        </view>
      </view>

      <text class="hint">首次使用建议选择「手机号一键登录」</text>
    </template>
  </view>
</template>

<style lang="scss" scoped>
.login {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  padding: 0 56rpx;
  background: linear-gradient(180deg, #eef4ff 0%, var(--color-bg) 42%);
}

/* ---- 品牌 ---- */
.brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-top: 140rpx;
  margin-bottom: 100rpx;
}

.brand__logo {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 160rpx;
  height: 160rpx;
  margin-bottom: 32rpx;
  background-color: var(--color-main);
  border-radius: 40rpx;
  box-shadow: 0 12rpx 32rpx rgb(32 128 247 / 28%);
}

.brand__logo-text {
  font-size: 80rpx;
  font-weight: 600;
  color: #fff;
}

.brand__name {
  font-size: 44rpx;
  font-weight: 600;
  color: var(--color-text);
}

.brand__slogan {
  margin-top: 12rpx;
  font-size: 26rpx;
  color: var(--color-text-3);
}

/* ---- 按钮 ---- */
.actions {
  display: flex;
  flex-direction: column;
}

.btn {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 96rpx;
  margin-bottom: 28rpx;
  font-size: 32rpx;
  font-weight: 600;
  line-height: 96rpx;
  border-radius: 48rpx;

  &--active {
    opacity: 0.86;
  }

  /* 微信绿：一眼能认出是微信登录 */
  &--wx {
    color: #fff;
    background-color: #07c160;
  }

  /* 手机号用品牌橙，与"主操作"语义一致（蓝留给跳转/链接） */
  &--phone {
    color: #fff;
    background-color: var(--color-accent);
  }

  /* 禁用态：微信的 button 会自带样式，这里显式压掉 */
  &[disabled] {
    opacity: 0.5;
  }
}

/* 图标：纯 CSS 画，不引图片/字体 */
.btn__icon {
  margin-right: 16rpx;

  /* 两个重叠的对话气泡，示意微信 */
  &--wx {
    position: relative;
    width: 36rpx;
    height: 30rpx;
    background-color: #fff;
    border-radius: 8rpx 8rpx 8rpx 2rpx;

    &::after {
      position: absolute;
      right: -10rpx;
      bottom: -6rpx;
      width: 20rpx;
      height: 16rpx;
      background-color: #fff;
      border-radius: 6rpx;
      content: '';
    }
  }

  /* 手机：一个圆角矩形 + 底部横线 */
  &--phone {
    width: 24rpx;
    height: 36rpx;
    border: 3rpx solid #fff;
    border-radius: 6rpx;
    background-color: transparent;
  }
}

/* ---- 协议 ---- */
.agree {
  display: flex;
  align-items: flex-start;
  margin-top: 32rpx;
}

.agree__box {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 32rpx;
  height: 32rpx;
  margin-top: 4rpx;
  margin-right: 14rpx;
  border: 2rpx solid var(--color-text-4);
  border-radius: 50%;

  &--on {
    background-color: var(--color-main);
    border-color: var(--color-main);
  }
}

/* 勾：两条白边旋转 45°，与全站其它勾选标记同一手法 */
.agree__tick {
  width: 8rpx;
  height: 14rpx;
  margin-top: -4rpx;
  border-right: 3rpx solid #fff;
  border-bottom: 3rpx solid #fff;
  transform: rotate(45deg);
}

.agree__text {
  flex: 1;
  font-size: 24rpx;
  line-height: 1.6;
  color: var(--color-text-3);
}

.agree__link {
  color: var(--color-main);
}

/* ---- 其它状态 ---- */
.hint {
  margin-top: 40rpx;
  font-size: 24rpx;
  color: var(--color-text-3);
  text-align: center;
}

.logged {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.logged__tip {
  margin-bottom: 40rpx;
  font-size: 30rpx;
  color: var(--color-text-2);
}

.btn--primary {
  color: #fff;
  background-color: var(--color-main);
}
</style>
