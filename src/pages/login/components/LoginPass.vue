<script setup lang="ts">
/**
 * 登录 - 账号密码（迁移自 `TJ_Project_Protal/src/pages/login/components/LoginPass.vue`）。
 *
 * 与 H5 的差异（只减少，不新增）：
 *   1. **不预填任何凭据**：H5 里那对 `18810966208 / 123456` 是它自己的本地联调测试号，
 *      小程序端一律留空；
 *   2. `el-form` 的 rules → `errors` 计算属性 + 提交前统一校验（与 H5 的做法一致，
 *      小程序端没有表单组件）；
 *   3. 「找回密码」入口砍掉：重置密码走的是短信验证码流程，与注册一起放在网页端
 *      （见 `pages/login/index.vue` 的文件头注释）；
 *   4. 登录成功后只 `emit('success')`，不再自己跳转：回跳逻辑统一由登录页处理，
 *      避免两种登录方式各写一份（H5 是各写一份）。
 *
 * ⚠️ 密码**不做客户端哈希**：H5 的登录组件是明文提交，后端用
 *    `passwordEncoder.matches(明文, 库里的哈希)` 校验（`tj-user` 的 `loginByPw`）。
 *    客户端先做 sha3 会让登录永远失败；`@/utils/sha3Helper` 在 H5 与后端都只是未被引用的工具类。
 */
import { computed, reactive, ref } from 'vue'

import { userLogins } from '@/api/user'
import { useUserStore } from '@/stores/user'

const emit = defineEmits<{ (e: 'success'): void }>()

const userStore = useUserStore()

/** 登录表单；`rememberMe` 后端会消费（决定 refresh token 是 7 天还是会话级），如实传 */
const formData = reactive({
  username: '',
  password: '',
  rememberMe: true,
})

/** 是否已提交过：避免刚进页面就一片红（与 H5 的 submitted 一致） */
const submitted = ref(false)

/** 字段级错误文案（文案取自 H5 的 i18n zh-CN） */
const errors = computed<{ username: string, password: string }>(() => ({
  username: formData.username.trim() ? '' : '请输入正确的用户名或手机号',
  password: formData.password ? '' : '请输入正确的密码',
}))

/** 提交中：按钮禁用 + 防重入 */
const loading = ref(false)

/** 提交登录：非 200 只能在这里判（响应拦截器对业务失败只 toast、不 reject） */
async function submitForm(): Promise<void> {
  submitted.value = true
  if (errors.value.username || errors.value.password) {
    uni.showToast({ title: '登录出错，请重新尝试', icon: 'none' })
    return
  }
  if (loading.value)
    return

  loading.value = true
  try {
    const res = await userLogins({
      username: formData.username.trim(),
      password: formData.password,
      rememberMe: formData.rememberMe,
    })

    if (res?.code !== 200) {
      uni.showToast({ title: res?.msg ?? '用户名或密码错误', icon: 'none' })
      return
    }

    // 登录接口的 data 就是 access token 字符串（不是 { token } 对象）
    const token = res.data
    if (!token) {
      uni.showToast({ title: '登录返回数据异常，请稍后重试', icon: 'none' })
      return
    }

    // token 必须先落到 store（并持久化到 uni 存储），后续 getUserInfo 才会带上 authorization 头
    userStore.setToken(token)
    emit('success')
  }
  catch {
    // 拦截器已统一 toast，这里只保证不崩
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
        <u-input v-model="formData.username" placeholder="请输入用户名或手机号" :border="false" />
      </view>
      <text v-if="submitted && errors.username" class="ft-12 text-danger">
        {{ errors.username }}
      </text>
    </view>

    <view class="mb-12px">
      <view class="rounded-4px border border-solid border-surface-2 px-10px">
        <u-input
          v-model="formData.password"
          type="password"
          placeholder="请输入密码"
          :border="false"
        />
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
