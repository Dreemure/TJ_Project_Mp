<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { getCurrentUser, updateUser } from '@/api/user'
import SignInRequired from '@/components/SignInRequired.vue'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const maxNicknameLength = 20
const emailPattern = /^[a-zA-Z0-9_-]+@[a-zA-Z0-9_-]+(\.[a-zA-Z0-9_-]+)+$/
const originalName = ref(user.userInfo?.name ?? '')
const nickname = ref(originalName.value)
const originalEmail = ref(user.userInfo?.email ?? '')
const email = ref(originalEmail.value)
const loading = ref(false)
const saving = ref(false)
const unbindingEmail = ref(false)
const avatarFailed = ref(false)
const errorMessage = ref('')
const trimmedName = computed(() => nickname.value.trim())
const trimmedEmail = computed(() => email.value.trim())
const hasBoundEmail = computed(() => originalEmail.value.trim().length > 0)
const isDirty = computed(
  () => trimmedName.value !== originalName.value || trimmedEmail.value !== originalEmail.value,
)
const canSave = computed(() => user.canViewAccount
  && !loading.value
  && !saving.value
  && !unbindingEmail.value
  && trimmedName.value.length > 0
  && trimmedName.value.length <= maxNicknameLength
  && isDirty.value)

async function loadProfile(): Promise<void> {
  if (!user.canViewAccount)
    return
  loading.value = true
  errorMessage.value = ''
  try {
    const profile = await getCurrentUser()
    user.setUserInfo(profile)
    originalName.value = profile.name ?? ''
    nickname.value = originalName.value
    originalEmail.value = profile.email ?? ''
    email.value = originalEmail.value
    avatarFailed.value = false
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '个人资料加载失败'
  }
  finally {
    loading.value = false
  }
}

async function saveProfile(): Promise<void> {
  if (!canSave.value)
    return

  const name = trimmedName.value
  const nextEmail = trimmedEmail.value
  if (nextEmail && !emailPattern.test(nextEmail)) {
    errorMessage.value = '邮箱格式不正确'
    return
  }

  saving.value = true
  errorMessage.value = ''
  try {
    const payload: { name?: string, email?: string } = {}
    if (name !== originalName.value)
      payload.name = name
    if (nextEmail !== originalEmail.value)
      payload.email = nextEmail
    await updateUser(payload)
    user.setUserInfo({ ...user.userInfo, name, email: nextEmail || undefined })
    originalName.value = name
    nickname.value = name
    originalEmail.value = nextEmail
    email.value = nextEmail
    uni.showToast({ title: '已保存', icon: 'success' })
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '保存失败，请重试'
  }
  finally {
    saving.value = false
  }
}

async function handleUnbindEmail(): Promise<void> {
  if (!hasBoundEmail.value || unbindingEmail.value || saving.value)
    return
  unbindingEmail.value = true
  errorMessage.value = ''
  try {
    await updateUser({ email: '' })
    user.setUserInfo({ ...user.userInfo, email: undefined })
    originalEmail.value = ''
    email.value = ''
    uni.showToast({ title: '邮箱已解绑', icon: 'success' })
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '解绑失败，请重试'
  }
  finally {
    unbindingEmail.value = false
  }
}

onLoad(loadProfile)
</script>

<template>
  <view class="page">
    <NavBar title="个人资料" back-fallback="/pages/my/index" />
    <view class="mp-content px-24rpx pb-48rpx pt-22rpx">
      <SignInRequired v-if="!user.canViewAccount" message="登录后可以查看和编辑个人资料。" />

      <view v-else class="fx-col gap-20rpx">
        <view class="profile-card fx-ct rounded-24rpx py-32rpx">
          <view class="h-118rpx w-118rpx fx-ct overflow-hidden rounded-full bg-main font-700 text-white">
            <image
              v-if="user.userInfo?.icon && !avatarFailed"
              class="h-full w-full"
              :src="user.userInfo.icon"
              mode="aspectFill"
              @error="avatarFailed = true"
            />
            <text v-else class="text-48rpx">{{ (originalName || '学').slice(0, 1) }}</text>
          </view>
        </view>

        <view class="card px-24rpx">
          <view class="min-h-98rpx flex items-center gap-18rpx">
            <text class="w-112rpx shrink-0 t-28 t-bold">昵称</text>
            <input
              v-model="nickname"
              class="min-w-0 flex-1 t-28"
              :disabled="loading || saving"
              :maxlength="maxNicknameLength"
              placeholder="请输入昵称"
              confirm-type="done"
              @confirm="saveProfile"
            >
            <text class="shrink-0 t-22 text-ink-2">{{ nickname.length }}/{{ maxNicknameLength }}</text>
          </view>
          <view class="min-h-98rpx flex items-center gap-18rpx border-t border-border">
            <text class="w-112rpx shrink-0 t-28 t-bold">手机号</text>
            <text class="t-28 text-ink-2">{{ user.userInfo?.cellPhone || '未绑定' }}</text>
          </view>
          <view class="min-h-98rpx flex items-center gap-18rpx border-t border-border">
            <text class="w-112rpx shrink-0 t-28 t-bold">邮箱</text>
            <input
              v-model="email"
              class="min-w-0 flex-1 t-28"
              :disabled="loading || saving || unbindingEmail"
              :maxlength="128"
              placeholder="未绑定，可输入邮箱保存"
              confirm-type="done"
              @confirm="saveProfile"
            >
            <text
              v-if="hasBoundEmail"
              class="shrink-0 t-24 text-danger"
              @click="handleUnbindEmail"
            >
              {{ unbindingEmail ? '解绑中…' : '解绑' }}
            </text>
          </view>
        </view>
        <text v-if="errorMessage" class="t-24 text-danger">{{ errorMessage }}</text>
        <button class="btn-main w-full disabled:opacity-45" :disabled="!canSave" @click="saveProfile">
          {{ saving ? '正在保存…' : '保存资料' }}
        </button>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.profile-card {
  background: linear-gradient(120deg, #ffede4, #fff7ee);
}
</style>
