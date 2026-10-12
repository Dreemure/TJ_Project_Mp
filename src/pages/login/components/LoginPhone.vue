<script setup lang="ts">
/**
 * 登录 - 短信验证码（迁移自 `TJ_Project_Protal/src/pages/login/components/LoginPhone.vue`）。
 *
 * 与 H5 的差异（只减少，不新增）：
 *   1. 倒计时从 `vue-hooks-plus` 的 `useInterval` + `useCounter` 换成原生 `setInterval`
 *      （小程序端**没有装 vue-hooks-plus**），并在 `onUnmounted` 里手动清理 ——
 *      小程序的定时器不会随页面销毁自动结束；
 *   2. 「找回密码」入口砍掉（同 LoginPass）；
 *   3. 登录成功后只 `emit('success')`，回跳统一交给登录页；
 *   4. 不预填手机号（H5 预填的是它自己的联调测试号）。
 *
 * 短信登录的契约与 H5 一致：验证码放在 `password` 字段里提交
 * （后端 `loginByVerifyCode(cellPhone, password)` 就是这么取的），`type=2` 由 api 层注入。
 */
import { computed, onUnmounted, reactive, ref } from 'vue'

import { phoneLogins, verifycode } from '@/api/user'
import { useUserStore } from '@/stores/user'

const emit = defineEmits<{ (e: 'success'): void }>()

const userStore = useUserStore()

/**
 * 手机号正则：与 H5 登录组件里的 `PHONE_REG` 完全一致。
 *
 * 它并不在 `@/utils/tool` 里（两端的 tool.ts 都只有 upperAlpha / timeFormat / amountConversion，
 * 没有 `verifyPone`），所以按 H5 的做法内联在这里，保证两端校验口径一致。
 */
const PHONE_REG = /^(?:13\d|14[014-9]|15[0-35-9]|16[2567]|17[0-8]|18\d|19[0-35-9])\d{8}$/
/** 验证码倒计时秒数（与 H5 一致） */
const COUNTDOWN_SECONDS = 60
/** 倒计时刷新间隔（毫秒） */
const COUNTDOWN_INTERVAL = 1000

/** 登录表单：`password` 在验证码登录时就是短信验证码 */
const formData = reactive({
  cellPhone: '',
  password: '',
  rememberMe: true,
})

/** 是否已提交过：避免刚进页面就一片红 */
const submitted = ref(false)

/** 字段级错误文案（文案取自 H5 的 i18n zh-CN） */
const errors = computed<{ cellPhone: string, password: string }>(() => ({
  cellPhone: PHONE_REG.test(formData.cellPhone.trim()) ? '' : '请输入正确的手机号',
  password: formData.password.trim() ? '' : '请输入正确的验证码',
}))

/** 倒计时剩余秒数；> 0 时「发送验证码」禁用 */
const countdown = ref(0)
/** 倒计时定时器句柄 */
let timer: ReturnType<typeof setInterval> | undefined

/** 停表：置空句柄，避免重复起表 */
function stopCountdown(): void {
  if (timer !== undefined) {
    clearInterval(timer)
    timer = undefined
  }
}

// 小程序页面卸载后定时器不会自动清理，必须手动清，否则会继续跑并触发 setData 警告
onUnmounted(stopCountdown)

function startCountdown(): void {
  stopCountdown()
  countdown.value = COUNTDOWN_SECONDS
  timer = setInterval(() => {
    countdown.value -= 1
    if (countdown.value <= 0) {
      countdown.value = 0
      stopCountdown()
    }
  }, COUNTDOWN_INTERVAL)
}

/** 发送中：按钮禁用，同时防连点重复发短信 */
const sending = ref(false)

/**
 * 发送验证码。
 * 与 H5 一致：只有 code === 200 才提示成功并起倒计时，失败什么都不做
 * （拦截器已统一 toast），倒计时中 / 请求中都直接忽略。
 */
async function verifycodeHandle(): Promise<void> {
  if (countdown.value > 0 || sending.value)
    return
  if (!PHONE_REG.test(formData.cellPhone.trim())) {
    uni.showToast({ title: '请输入正确的手机号', icon: 'none' })
    return
  }

  sending.value = true
  try {
    const res = await verifycode({ phone: formData.cellPhone.trim() })
    if (res?.code !== 200)
      return

    uni.showToast({ title: '验证码发送成功', icon: 'none' })
    startCountdown()
  }
  catch {
    // 拦截器已统一 toast
  }
  finally {
    sending.value = false
  }
}

/** 提交中：按钮禁用 + 防重入 */
const loading = ref(false)

/** 提交登录：短信登录失败分支与 H5 一致（非 200 由页面提示） */
async function submitForm(): Promise<void> {
  submitted.value = true
  if (errors.value.cellPhone || errors.value.password) {
    uni.showToast({ title: '手机号或验证码错误', icon: 'none' })
    return
  }
  if (loading.value)
    return

  loading.value = true
  try {
    const res = await phoneLogins({
      cellPhone: formData.cellPhone.trim(),
      // 验证码登录时后端直接把 password 当验证码取
      password: formData.password.trim(),
      rememberMe: formData.rememberMe,
    })

    if (res?.code !== 200) {
      uni.showToast({ title: res?.msg ?? '手机号或验证码错误', icon: 'none' })
      return
    }

    const token = res.data
    if (!token) {
      uni.showToast({ title: '登录返回数据异常，请稍后重试', icon: 'none' })
      return
    }

    userStore.setToken(token)
    emit('success')
  }
  catch {
    // 拦截器已统一 toast
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <view class="pt-24px">
    <view class="mb-12px">
      <view class="rounded-4px border border-solid border-surface-2 px-10px">
        <u-input
          v-model="formData.cellPhone"
          type="number"
          :maxlength="11"
          placeholder="请输入手机号"
          :border="false"
        />
      </view>
      <text v-if="submitted && errors.cellPhone" class="ft-12 text-danger">
        {{ errors.cellPhone }}
      </text>
    </view>

    <view class="mb-12px">
      <view class="fx-al-ct">
        <view class="min-w-0 flex-1 rounded-4px border border-solid border-surface-2 px-10px">
          <u-input v-model="formData.password" placeholder="请输入验证码" :border="false" />
        </view>
        <view
          class="ml-10px w-100px shrink-0 text-center ft-14"
          :class="countdown > 0 || sending ? 'text-ink-4' : 'text-main'"
          @click="verifycodeHandle"
        >
          {{ countdown > 0 ? `${countdown}s` : '发送验证码' }}
        </view>
      </view>
      <text v-if="submitted && errors.password" class="ft-12 text-danger">
        {{ errors.password }}
      </text>
    </view>

    <view class="fx-sb fx-al-ct mb-15px ft-14">
      <u-checkbox v-model="formData.rememberMe" label="7天免登录" size="16" />
    </view>

    <u-button
      type="primary"
      shape="circle"
      :loading="loading"
      :text="loading ? '登录中…' : '登 录'"
      @click="submitForm"
    />
  </view>
</template>
