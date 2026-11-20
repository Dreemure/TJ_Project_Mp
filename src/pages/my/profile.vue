<script setup lang="ts">
import { onLoad } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { getCurrentUser, updateUser } from '@/api/user'
import SignInRequired from '@/components/SignInRequired.vue'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const maxNicknameLength = 20
const originalName = ref(user.userInfo?.name ?? '')
const nickname = ref(originalName.value)
const loading = ref(false)
const saving = ref(false)
const avatarFailed = ref(false)
const errorMessage = ref('')
const trimmedName = computed(() => nickname.value.trim())
const canSave = computed(() => user.canViewAccount
  && !loading.value
  && !saving.value
  && trimmedName.value.length > 0
  && trimmedName.value.length <= maxNicknameLength
  && trimmedName.value !== originalName.value)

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
  saving.value = true
  errorMessage.value = ''
  try {
    await updateUser({ name })
    user.setUserInfo({ ...user.userInfo, name })
    originalName.value = name
    nickname.value = name
    uni.showToast({ title: '已保存', icon: 'success' })
  }
  catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '保存失败，请重试'
  }
  finally {
    saving.value = false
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
