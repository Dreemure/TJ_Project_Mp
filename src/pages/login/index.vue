<script setup lang="ts">
import type { PhoneAuthEvent } from '@/api/auth'

/**
 * 登录页（微信一键登录 / 手机号一键登录）。
 *
 * <h3>两种登录方式在微信侧的区别（这是本页最容易做错的地方）</h3>
 * <table>
 *   <tr><th></th><th>微信一键登录</th><th>手机号一键登录</th></tr>
 *   <tr><td>用户动作</td><td>点普通按钮</td><td>点 `open-type="getPhoneNumber"` 的按钮</td></tr>
 *   <tr><td>前端拿到</td><td>`wx.login()` 的 code</td><td>code + getPhoneNumber 回调的 phoneCode</td></tr>
 *   <tr><td>服务端拿到</td><td>openid</td><td>手机号</td></tr>
 * </table>
 *
 * <p>⚠️ **手机号必须用 `<button open-type="getPhoneNumber">`**，不能用普通按钮配 `@click`——
 * 微信要求"授权手机号"这个动作由按钮的 open-type 触发，普通调用拿不到 code。
 *
 * <h3>当前服务端状态</h3>
 * 后端的手机号解密（`getuserphonenumber`）还需要 access_token 缓存，尚未实现；
 * 微信一键登录还需要 user 表加 openid 字段。两者都会返回**明确的业务错误**，
 * 本页把错误原样提示给用户，不做假成功。详见 `TJ_Project_Api/docs/miniapp-login.md`。
 */
import { computed, ref } from 'vue'
import {
  extractPhoneCode,
  getWxCode,

  WX_LOGIN_TYPE,
  wxLogin,
} from '@/api/auth'
import { getCurrentUser } from '@/api/user'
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

/** 登录成功后的收尾：存 token、拉资料、回上一页 */
async function afterLogin(token: string): Promise<void> {
  userStore.setToken(token)

  // 拉一次用户资料（失败不影响登录本身，页面上会退化成占位昵称）
  try {
    const detail = await getCurrentUser()
    if (detail) {
      userStore.setUserInfo(detail)
    }
  }
  catch {
    // 静默：资料可以稍后再拉
  }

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

/** 统一的失败处理：把可读原因提示出来 */
function handleError(e: unknown): void {
  const message = e instanceof Error ? e.message : '登录失败，请重试'
  uni.showToast({ title: message, icon: 'none', duration: 2500 })
}

/** 微信一键登录：只取 code */
async function handleWxLogin(): Promise<void> {
  if (!requireAgree() || loading.value) {
    return
  }
  loading.value = true
  pending.value = 'wx'
  try {
    const code = await getWxCode()
    const token = await wxLogin({ type: WX_LOGIN_TYPE.MINIPROGRAM, code })
    await afterLogin(token)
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
 * 手机号一键登录：code + phoneCode。
 *
 * <p>注意入参是 `getPhoneNumber` 的**回调事件**，不是普通点击事件 ——
 * 手机号 code 就在 `event.detail.code` 里。同时仍要 `wx.login()` 拿 code，
 * 因为服务端要一并校验"是同一个微信用户"。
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
    const code = await getWxCode()
    const token = await wxLogin({ type: WX_LOGIN_TYPE.PHONE, code, phoneCode })
    await afterLogin(token)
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
          注意它拿不到手机号，所以服务端需要 openid 才能定位账号（目前未实现）。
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
