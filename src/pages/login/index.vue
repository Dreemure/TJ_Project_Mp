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
import { onShow } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import {
  extractPhoneCode,
  getCaptcha,
  getWxCode,
  phoneLogin,
  wxLogin,
} from '@/api/auth'
import { toUserInfo } from '@/api/user'
import { isLocalH5Preview } from '@/preview/mode'
import { useUserStore } from '@/stores/user'

const userStore = useUserStore()

/** 是否正在登录（两个按钮共用，防止并发点击） */
const loading = ref(false)

/** 当前进行中的方式，用于按钮文案 */
const pending = ref<'wx' | 'phone' | ''>('')

/** 已勾选的用户协议；未勾选不允许登录 */
const agreed = ref(false)

/** 图形验证码（登录前必填） */
const captcha = ref<{ captchaId: string, image: string } | null>(null)
const captchaInput = ref('')
const captchaLoading = ref(false)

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

/** 拉取/刷新图形验证码。 */
async function refreshCaptcha(): Promise<void> {
  if (captchaLoading.value) {
    return
  }
  captchaLoading.value = true
  try {
    captcha.value = await getCaptcha()
    captchaInput.value = ''
  }
  catch (e) {
    uni.showToast({ title: e instanceof Error ? e.message : '验证码加载失败', icon: 'none' })
  }
  finally {
    captchaLoading.value = false
  }
}

/** 登录前校验已填验证码（格式层面，真正的校验在服务端）。 */
function requireCaptcha(): boolean {
  if (captcha.value && captchaInput.value.trim().length === 4) {
    return true
  }
  uni.showToast({ title: '请先输入图形验证码', icon: 'none' })
  return false
}

/**
 * 保存访问令牌、刷新令牌和登录响应中的用户资料，再返回上一页或首页。
 */
function afterLogin(result: LoginResult): void {
  // 过期时间一起落盘：启动时可直接丢弃过期会话，不必先打一次 401。
  userStore.setTokens(result.token, result.refreshToken, result.expiresIn, result.refreshExpiresIn)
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
  // 验证码是一次性消费的：填错时自动换一张并清空输入，避免用户对着已作废的图反复重试
  if (message.includes('图形验证码')) {
    captchaInput.value = ''
    void refreshCaptcha()
  }
  uni.showToast({ title: message, icon: 'none', duration: 2500 })
}

/** 微信一键登录：只取 wx.login 的 code */
async function handleWxLogin(): Promise<void> {
  if (!requireAgree() || loading.value) {
    return
  }
  if (!requireCaptcha()) {
    return
  }
  loading.value = true
  pending.value = 'wx'
  try {
    const code = await getWxCode()
    afterLogin(await wxLogin({
      code,
      captchaId: captcha.value?.captchaId ?? '',
      captchaCode: captchaInput.value,
    }))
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
  if (!requireCaptcha()) {
    return
  }

  loading.value = true
  pending.value = 'phone'
  try {
    // 用户拒绝授权时这里会抛，提示"需要授权手机号才能登录"
    const phoneCode = extractPhoneCode(event)
    afterLogin(await phoneLogin({
      code: phoneCode,
      captchaId: captcha.value?.captchaId ?? '',
      captchaCode: captchaInput.value,
    }))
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

onShow(() => {
  if (isLocalH5Preview) {
    goHome()
    return
  }
  // #ifndef H5
  void refreshCaptcha()
  // #endif
})
</script>

<template>
  <view class="page login">
    <NavBar :show-back="false" :transparent="true" title="" />

    <!-- 品牌区 -->
    <view class="brand">
      <!--
        应用图标：`src/static/logo.svg` —— 由 `public/favicon.ico` **矢量化的真 SVG**
        （三条贝塞尔路径 + 烘焙好的 120° 旋转，不含 transform / filter / mask，
         对小程序 SVG 渲染器的兼容性最好）。
        它自带品牌色，所以这里**不再套蓝色底框** —— 原来的蓝底 + "天"字
        是占位方案，与真图标叠加会把图里的蓝色吃掉。

        ⚠️ 后备：同目录另有一份 `logo.png`（同图，190×179），是矢量化之前的位图，
        **当前未被引用**。留着是因为"小程序 `<image>` 渲染本地 SVG"这一条没法在
        本机真机验证 —— 万一某些基础库上不显示，把下面 src 改成 `/static/logo.png`
        即可，其余都不用动；确认 SVG 正常后可以删掉它。
      -->
      <image class="brand__logo" src="/static/logo.svg" mode="aspectFit" />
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
      <!-- #ifdef H5 -->
      <view class="actions">
        <text class="hint">H5 预览可直接浏览课程。请在微信小程序中完成登录。</text>
        <button class="btn btn--primary" @click="goHome">
          浏览课程
        </button>
      </view>
      <!-- #endif -->
      <!-- #ifndef H5 -->
      <!-- 登录按钮区 -->
      <view class="actions">
        <!-- 图形验证码：登录前的人机校验，点击图片刷新 -->
        <view class="captcha">
          <image class="captcha__img" :src="captcha?.image || ''" mode="aspectFit" @click="refreshCaptcha" />
          <input
            v-model="captchaInput"
            class="captcha__input"
            type="number"
            :maxlength="4"
            placeholder="图形验证码"
            placeholder-class="captcha__placeholder"
          >
          <text class="captcha__refresh" @click="refreshCaptcha">换一张</text>
        </view>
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
          <image class="btn__icon" src="/static/wechat.svg" mode="aspectFit" />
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
      <!-- #endif -->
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

/* 应用图标（真 SVG）：直接展示，不套底框 —— 它自带品牌色 */
.brand__logo {
  width: 168rpx;
  height: 168rpx;
  margin-bottom: 32rpx;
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

  /* 细长比例：原为 96rpx 高（偏"厚"），改为 80rpx —— 宽度不变，高度收 1/6，
     按钮更修长；圆角同步取高度的一半以维持胶囊形 */
  height: 80rpx;
  margin-bottom: 28rpx;
  font-size: 30rpx;
  font-weight: 600;
  line-height: 80rpx;
  border-radius: 40rpx;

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

/*
  图标：
  - 微信图标是外部 SVG（`src/static/wechat.svg`，官方绿底白标的规范配色，
    填充色已改为 #FFFFFF —— 否则 #28C445 的绿压在 #07C160 的绿底上几乎看不见）；
  - 手机图标仍是纯 CSS 画的（没有对应素材，且它只是简单描边，够用）。
*/
.btn__icon {
  flex-shrink: 0;
  width: 34rpx;
  height: 34rpx;
  margin-right: 14rpx;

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
.captcha {
  display: flex;
  align-items: center;
  gap: 16rpx;
  margin-bottom: 28rpx;
}

.captcha__img {
  width: 240rpx;
  height: 80rpx;
  border-radius: 12rpx;
  background: #f5f7fa;
}

.captcha__input {
  flex: 1;
  height: 80rpx;
  line-height: 80rpx;
  padding: 0 20rpx;
  font-size: 28rpx;
  background: #fff;
  border-radius: 12rpx;
}

.captcha__placeholder {
  color: var(--color-text-3);
}

.captcha__refresh {
  font-size: 24rpx;
  color: var(--color-text-3);
}
</style>
