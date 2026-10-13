<script setup lang="ts">
/**
 * 个人资料页。
 *
 * 结构：头像 → 昵称 → 手机号（只读）→ 角色（只读）→ 保存。
 *
 * <h3>为什么手机号和角色是只读的</h3>
 * 手机号是账号唯一标识（改它等于换账号，要走专门的换绑流程 + 验证码），
 * 角色是权限数据（用户不能自己改）。把它们做成只读并给出说明，
 * 比放一个点了会失败的输入框更清楚。
 *
 * <h3>保存写的是哪张表</h3>
 * `PUT /api/profile` 写的是小程序后端自己的 `tj_user.mp_account`，
 * **不会**改 Java 侧的 `tj_user.user_detail` —— 同一个用户在两边的昵称
 * 可能不同，这是**有意**的（各自维护），不要为了"看起来同步"去两边互相写。
 */
import { computed, ref } from 'vue'

import { updateUser } from '@/api/user'
import { useUserStore } from '@/stores/user'

const userStore = useUserStore()

/** 昵称（可编辑）。初值取 store 里的，未登录给空串 */
const nickname = ref(userStore.userInfo?.name ?? '')

/** 头像地址（只展示；换头像要走上传，见下方说明） */
const avatar = computed(() => userStore.userInfo?.icon ?? '')

/**
 * 角色名。
 *
 * <p>⚠️ 这是个**写死的展示值**：小程序后端的账号模型里没有"角色"这个概念
 * （`mp_account` 只有 `linked` —— 是否已按手机号关联到 Java 侧的老账号）。
 * 与其编一个字段，不如就用中性文案；真要做角色展示，
 * 得先在后端把"小程序账号 → 角色"的关系建起来。
 */
const roleName = '学员'
const cellPhone = computed(() => userStore.userInfo?.cellPhone || '未绑定')

/** 昵称长度上限，与门户/后台的校验口径一致 */
const NICKNAME_MAX = 20

const saving = ref(false)

const canSave = computed(
  () => !saving.value && nickname.value.trim().length > 0 && nickname.value.trim().length <= NICKNAME_MAX,
)

async function handleSave(): Promise<void> {
  const name = nickname.value.trim()
  if (!name) {
    uni.showToast({ title: '昵称不能为空', icon: 'none' })
    return
  }
  if (name.length > NICKNAME_MAX) {
    uni.showToast({ title: `昵称不能超过 ${NICKNAME_MAX} 个字`, icon: 'none' })
    return
  }

  saving.value = true
  try {
    // 真实接口：`PUT /api/profile`（PATCH 语义，只提交要改的字段）
    await updateUser({ name })
    userStore.setUserInfo({ ...userStore.userInfo, name })
    uni.showToast({ title: '保存成功', icon: 'success' })
    setTimeout(() => uni.navigateBack(), 600)
  }
  catch (e) {
    // 请求层已提示，这里只兜底
    const message = e instanceof Error ? e.message : '保存失败，请重试'
    uni.showToast({ title: message, icon: 'none' })
  }
  finally {
    saving.value = false
  }
}

/**
 * 修改头像。
 *
 * <p>头像需要**上传图片 → 拿到 fileId → 再把地址提交上去**，是三步流程
 * （后端文件服务在 `/media`）。这里先给出明确说明，不做"看起来能点但实际不生效"的假入口。
 */
function handleAvatarTap(): void {
  uni.showToast({ title: '头像上传待接入（需文件服务）', icon: 'none' })
}

function goBack(): void {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
  }
  else {
    uni.reLaunch({ url: '/pages/my/index' })
  }
}
</script>

<template>
  <view class="page">
    <NavBar title="个人资料" :show-back="true" @back="goBack" />

    <!-- 头像 -->
    <view class="avatar-block">
      <view class="avatar" hover-class="avatar--active" @click="handleAvatarTap">
        <image v-if="avatar" class="avatar__img" :src="avatar" mode="aspectFill" />
        <text v-else class="avatar__text">{{ (nickname || '学').slice(0, 1) }}</text>
      </view>
      <text class="avatar-tip">点击更换头像</text>
    </view>

    <!-- 表单 -->
    <view class="form card">
      <view class="field">
        <text class="field__label">昵称</text>
        <input
          v-model="nickname"
          class="field__input"
          type="text"
          placeholder="请输入昵称"
          placeholder-class="field__ph"
          :maxlength="NICKNAME_MAX"
        >
        <text class="field__count">{{ nickname.length }}/{{ NICKNAME_MAX }}</text>
      </view>

      <view class="field field--readonly">
        <text class="field__label">手机号</text>
        <text class="field__value">{{ cellPhone }}</text>
      </view>

      <view class="field field--readonly">
        <text class="field__label">角色</text>
        <text class="field__value">{{ roleName }}</text>
      </view>
    </view>

    <text class="note">
      手机号是账号唯一标识，如需更换请在「设置 → 账号安全」中通过验证码换绑；
      角色由管理员分配，不能自行修改。
    </text>

    <view class="actions">
      <button
        class="save"
        :class="{ 'save--disabled': !canSave }"
        :disabled="!canSave"
        @click="handleSave"
      >
        {{ saving ? '保存中…' : '保存' }}
      </button>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* ---- 头像 ---- */
.avatar-block {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 56rpx 0 40rpx;
}

.avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 160rpx;
  height: 160rpx;
  overflow: hidden;
  background-color: var(--color-main);
  border-radius: 50%;

  &--active {
    opacity: 0.85;
  }
}

.avatar__img {
  width: 100%;
  height: 100%;
}

.avatar__text {
  font-size: 64rpx;
  font-weight: 600;
  color: #fff;
}

.avatar-tip {
  margin-top: 16rpx;
  font-size: 24rpx;
  color: var(--color-text-3);
}

/* ---- 表单 ---- */
.form {
  margin: 0 24rpx;
}

.field {
  display: flex;
  align-items: center;
  height: 104rpx;
  padding: 0 24rpx;
  border-bottom: 1rpx solid var(--color-border);

  &:last-child {
    border-bottom: none;
  }

  &--readonly {
    justify-content: space-between;
  }
}

.field__label {
  flex-shrink: 0;
  width: 140rpx;
  font-size: 30rpx;
  color: var(--color-text);
}

.field__input {
  flex: 1;
  min-width: 0;
  height: 104rpx;
  font-size: 30rpx;
  color: var(--color-text);
}

.field__ph {
  color: var(--color-text-4);
}

.field__count {
  flex-shrink: 0;
  margin-left: 12rpx;
  font-size: 22rpx;
  color: var(--color-text-4);
}

/* 只读字段用更浅的颜色，视觉上就"不可改"，不用额外加禁用态 */
.field__value {
  font-size: 30rpx;
  color: var(--color-text-3);
}

.note {
  display: block;
  padding: 24rpx 32rpx;
  font-size: 24rpx;
  line-height: 1.7;
  color: var(--color-text-3);
}

/* ---- 保存 ---- */
.actions {
  padding: 24rpx;
}

.save {
  height: 96rpx;
  font-size: 32rpx;
  font-weight: 600;
  line-height: 96rpx;
  color: #fff;
  background-color: var(--color-accent);
  border-radius: 48rpx;

  &--disabled {
    opacity: 0.5;
  }
}
</style>
