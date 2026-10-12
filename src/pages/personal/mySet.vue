<script setup lang="ts">
import type { ApiResponse } from '@/api/types'
/**
 * 个人设置（迁移自 `TJ_Project_Protal/src/pages/personal/mySet.vue`）。
 *
 * 保留：
 *   - 基本信息：昵称（`UserDetailVO.name`）、头像（`icon`）、性别（`gender`）；
 *   - 头像上传：小程序没有 `<input type="file">`，改用 `uni.chooseImage` + `uni.uploadFile`，
 *     直传 tj-media 的 `POST /v2/files`（H5 直传的是它自己的 `${host}/ms/files`，同一个服务）；
 *   - 换绑手机号：`updatePhone`（后端 `PUT /user/v2/users/phone`，当前不校验短信验证码，只校验格式与占用）；
 *   - 退出登录：接口失败也要清本地登录态（与 H5 的 LeftNav 一致）。
 *
 * 与 H5 的差异（只减少或平台适配，不新增）：
 *   1. H5 的「个人设置」两态用 `TableSwitchBar`，端上复用个人中心的胶囊版 `TableSwitch`，文案不变；
 *   2. H5 保存资料后用 `location.reload()` 整页刷新（小程序没有这个 API），
 *      改成重新拉一次 `getUserInfo()` 刷新 store 与页面；
 *   3. 「登录密码 - 修改」H5 是一句"功能暂未实现"的提示，端上改成把用户带回「基本信息」
 *      —— 后端没有独立的改密接口，改密就是和资料同一个 `PUT /user/v2/users`；
 *   4. 「绑定邮箱 - 去解绑」后端同样没有接口，端上只展示、不留死按钮。
 *
 * ⚠️ 密码**不做客户端哈希**（`computeSha3Hash` 在这里用不上）：
 *    H5 的 mySet 是**明文**提交 oldPassword / password，后端 `updateUserWithPassword` 用
 *    `passwordEncoder.matches(明文, 库里的哈希)` 校验原密码、再用 BCrypt 存新密码。
 *    客户端先 sha3 会让原密码校验永远失败（"用户名或密码错误"），
 *    而 `@/utils/sha3Helper` 在 H5 与后端都只是**未被任何代码引用**的工具类（全仓只有定义）。
 *    这里与 H5 保持完全一致的明文提交，避免把两端的登录/改密口径搞成两套。
 */
import { onLoad } from '@dcloudio/uni-app'

import { computed, reactive, ref } from 'vue'
import { MEDIA_API_PREFIX } from '@/api/prefix'
import { getUserInfo, updatePhone, updateUserInfo, userLogout } from '@/api/user'
import proxy from '@/config/proxy'
import { useUserStore } from '@/stores/user'

import CardsTitle from './components/CardsTitle.vue'
import TableSwitch from './components/TableSwitch.vue'

definePage({
  style: {
    navigationBarTitleText: '个人设置',
  },
})

/** 上传接口（tj-media 的 `POST /v2/files`）返回的文件信息，对应后端 `FileDTO` */
interface FileDTO {
  id?: number | string
  filename?: string
  /** 文件访问路径 */
  path?: string
}

const store = useUserStore()

/** 未登录：整页降级成明确的空态（H5 是受保护路由，端上不能白页） */
const logged = computed(() => store.token !== '')

/** 两个分页：基本信息 / 安全设置（与 H5 的 tabData 一致） */
const tabs = [
  { id: 0, name: '基本信息' },
  { id: 1, name: '安全设置' },
]
const act = ref(0)
function changeTab(id: number): void {
  act.value = id
}

/**
 * 表单：字段名对齐后端 `UserFormDTO`（name / icon / gender / oldPassword / password）。
 *
 * ⚠️ `PUT /user/v2/users` 的后端实现是 `updateUserWithPassword`：`oldPassword` 与 `password`
 * 都标了 `@NotNull`，**只改昵称也得把原密码与新密码一起传**，否则直接 400
 * （见 `@/api/user` 的 `UserFormDTO` 注释），所以这两个密码框不能省。
 */
const user = reactive({
  name: store.userInfo.name ?? store.userInfo.username ?? '',
  icon: store.userInfo.icon ?? '',
  gender: Number(store.userInfo.gender ?? 0),
  /** 原密码（后端必填） */
  oldPassword: '',
  /** 新密码（后端必填） */
  password: '',
})

/** 头像预览：上传成功后就是服务器返回的路径 */
const avatar = ref(user.icon)

/** H5 的手机号脱敏展示口径：11 位中间四位打码 */
const phoneText = computed(() => {
  const phone = store.userInfo.cellPhone ?? ''
  if (!phone)
    return '未绑定'
  return phone.length === 11 ? `${phone.slice(0, 3)}****${phone.slice(7)}` : phone
})
const emailText = computed(() => store.userInfo.email || '未绑定')

/** 重新拉用户信息刷新 store；后端不可用时保留 store 里的旧值，不阻塞页面 */
async function refreshUserInfo(): Promise<void> {
  try {
    const res = await getUserInfo()
    if (res?.code === 200 && res.data) {
      store.setUserInfo(res.data)
      avatar.value = res.data.icon ?? ''
    }
  }
  catch {
    // 拦截器已统一提示
  }
}

onLoad(() => {
  if (logged.value)
    void refreshUserInfo()
})

// ---------------- 头像上传 ----------------
/** 上传地址：本项目网关前缀是 `/media`（H5 用的是它自己的 `/ms`），服务端路径是 `/v2/files` */
const env = (import.meta.env.MODE || 'development') as keyof typeof proxy
const host = proxy[env]?.host ?? proxy.development.host
const uploadUrl = `${host}${MEDIA_API_PREFIX}/v2/files`

const uploading = ref(false)

function uploadFailed(): void {
  uni.showToast({ title: '图片上传出错，请联系管理员', icon: 'none' })
}

/** `uni.uploadFile` 只给字符串，业务码与文件路径要自己解（正常是 `ApiResponse<FileDTO>`） */
function parseFilePath(raw: string): string {
  try {
    const body = JSON.parse(raw) as ApiResponse<FileDTO>
    if (body?.code === 200 && body.data?.path)
      return body.data.path
  }
  catch {
    // 非 JSON（例如网关的错误页）按失败处理
  }
  return ''
}

function chooseAvatar(): void {
  if (uploading.value)
    return

  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    success: (res) => {
      const filePath = res.tempFilePaths[0]
      if (!filePath)
        return

      uploading.value = true
      uni.uploadFile({
        url: uploadUrl,
        filePath,
        name: 'file',
        header: { authorization: store.token },
        success: (upload) => {
          const path = parseFilePath(upload.data)
          if (!path) {
            uploadFailed()
            return
          }
          // 只改本地表单值，等用户点「更新信息」再落库（与 H5 一致）
          user.icon = path
          avatar.value = path
        },
        fail: uploadFailed,
        complete: () => {
          uploading.value = false
        },
      })
    },
  })
}

// ---------------- 更新信息 ----------------
/** 保存中：按钮禁用 + 防重入 */
const saving = ref(false)

async function updateUserInfoHandle(): Promise<void> {
  if (user.oldPassword === '' || user.password === '') {
    uni.showToast({ title: '修改信息需同时设置密码，请输入原密码与新密码', icon: 'none' })
    return
  }
  if (saving.value)
    return

  saving.value = true
  try {
    await updateUserInfo({
      name: user.name,
      icon: user.icon,
      gender: user.gender,
      oldPassword: user.oldPassword,
      password: user.password,
    })

    // H5 在这里整页 reload，小程序端用「重新拉用户信息 + 清空密码框」等价替代
    await refreshUserInfo()
    user.oldPassword = ''
    user.password = ''
    uni.showToast({ title: '资料更新成功', icon: 'none' })
  }
  catch {
    // 拦截器已统一提示（原密码错误等业务错误也走这里）
  }
  finally {
    saving.value = false
  }
}

// ---------------- 修改绑定手机号 ----------------
/** 与后端 `RegexConstants.PHONE_PATTERN` 一致（与 H5 的 mySet 同一份）；最终以后端校验为准 */
const PHONE_PATTERN = /^1(?:[38]\d|4[579]|5[0-3,5-9]|66|7[0135-8]|9[89])\d{8}$/

const phonePopup = ref(false)
const newPhone = ref('')

function openPhoneEdit(): void {
  // 每次打开都清空，避免把上一次输到一半的号码带进来
  newPhone.value = ''
  phonePopup.value = true
}

/**
 * 提交换绑。
 *
 * 后端契约：`PUT /user/v2/users/phone`（`UpdatePhoneDTO`），身份由网关透传，前端只提交新号码。
 * 格式、与当前号码相同、未填写这三种前端能拦的错误先拦掉，省一次往返、提示也更具体。
 */
async function submitPhone(): Promise<void> {
  const phone = newPhone.value.trim()
  if (!phone) {
    uni.showToast({ title: '请输入新的手机号', icon: 'none' })
    return
  }
  if (!PHONE_PATTERN.test(phone)) {
    uni.showToast({ title: '手机号格式不正确', icon: 'none' })
    return
  }
  if (phone === store.userInfo.cellPhone) {
    uni.showToast({ title: '新手机号与当前绑定的一致', icon: 'none' })
    return
  }

  try {
    const res = await updatePhone(phone)
    if (res?.code === 200) {
      uni.showToast({ title: '手机号修改成功', icon: 'none' })
      phonePopup.value = false
      // 换绑后 username 也跟着变（后端把两者一起改），不刷新的话页面还显示旧号码
      await refreshUserInfo()
    }
  }
  catch {
    // 拦截器已统一提示（号码被占用等业务错误也走这里）
  }
}

/** 「登录密码」的修改入口：后端没有独立改密接口，改密就是「基本信息」里那次提交 */
function goChangePassword(): void {
  act.value = 0
  uni.showToast({ title: '密码在「基本信息」里与原密码一起提交修改', icon: 'none' })
}

// ---------------- 退出登录 ----------------
async function doLogout(): Promise<void> {
  try {
    await userLogout()
  }
  catch {
    // 拦截器已统一提示，这里继续走本地登出（否则用户会「退不出去」）
  }
  store.logout()
  uni.showToast({ title: '已退出登录', icon: 'none' })
  // 「我的」是 tabBar 页：navigateTo 不能跳 tab 页，必须用 switchTab
  uni.switchTab({ url: '/pages/personal/index' })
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

function goLogin(): void {
  uni.navigateTo({ url: '/pages/login/index' })
}
</script>

<template>
  <view class="page-wrap">
    <!-- 未登录：给明确入口，而不是空白页 -->
    <view v-if="!logged" class="page-card fx-cl-ct py-30px">
      <text class="ft-14 text-ink-3">登录后可查看与修改个人资料</text>
      <u-button
        class="mt-12px"
        type="primary"
        size="mini"
        shape="circle"
        text="去登录"
        @click="goLogin"
      />
    </view>

    <template v-else>
      <view class="page-card">
        <view class="mb-10px">
          <CardsTitle title="个人设置" />
        </view>
        <TableSwitch :data="tabs" @change-table="changeTab" />
      </view>

      <!-- 基本信息 -->
      <view v-if="act === 0" class="page-card">
        <!-- 头像：上传后只改本地表单值，随「更新信息」一起提交 -->
        <view class="fx-cl-ct py-10px">
          <u-avatar :src="avatar" :text="user.name" size="large" />
          <u-button
            class="mt-10px"
            type="primary"
            size="mini"
            shape="circle"
            plain
            :loading="uploading"
            :text="uploading ? '上传中…' : '上传头像'"
            @click="chooseAvatar"
          />
        </view>

        <view class="fx-al-ct border-b border-solid border-surface-2 py-8px">
          <text class="w-70px shrink-0 ft-14 text-ink-3">昵称：</text>
          <view class="min-w-0 flex-1">
            <u-input v-model="user.name" placeholder="请输入内容" />
          </view>
        </view>

        <view class="fx-al-ct border-b border-solid border-surface-2 py-8px">
          <text class="w-70px shrink-0 ft-14 text-ink-3">性别：</text>
          <u-radio-group v-model="user.gender">
            <u-radio :name="0" label="男" />
            <u-radio :name="1" label="女" />
          </u-radio-group>
        </view>

        <!-- 原密码 / 新密码：后端两个字段都是 @NotNull，改资料必须一起提交 -->
        <view class="fx-al-ct border-b border-solid border-surface-2 py-8px">
          <text class="w-70px shrink-0 ft-14 text-ink-3">原密码：</text>
          <view class="min-w-0 flex-1">
            <u-input v-model="user.oldPassword" type="password" placeholder="请输入原密码" />
          </view>
        </view>

        <view class="fx-al-ct border-b border-solid border-surface-2 py-8px">
          <text class="w-70px shrink-0 ft-14 text-ink-3">新密码：</text>
          <view class="min-w-0 flex-1">
            <u-input v-model="user.password" type="password" placeholder="请输入新密码" />
          </view>
        </view>

        <view class="mt-20px">
          <u-button
            type="primary"
            shape="circle"
            :loading="saving"
            :text="saving ? '保存中…' : '更新信息'"
            @click="updateUserInfoHandle"
          />
        </view>
      </view>

      <!-- 安全设置 -->
      <template v-else>
        <view class="page-card ft-14">
          <view class="fx-sb fx-al-ct divider-b py-12px">
            <view>
              <text class="mr-10px">登录密码</text>
              <text class="text-ink-3">当前密码强度：</text>
            </view>
            <text class="text-main" @click="goChangePassword">修改</text>
          </view>

          <view class="fx-sb fx-al-ct divider-b py-12px">
            <view>
              <text class="mr-10px">绑定手机</text>
              <text class="text-ink-3">已绑定手机：{{ phoneText }}</text>
            </view>
            <text class="text-main" @click="openPhoneEdit">修改</text>
          </view>

          <!-- 绑定邮箱：后端没有改绑 / 解绑接口，只展示（不留会骗人的死按钮） -->
          <view class="fx-sb fx-al-ct py-12px">
            <view>
              <text class="mr-10px">绑定邮箱</text>
              <text class="text-ink-3">已绑定邮箱：{{ emailText }}</text>
            </view>
          </view>
        </view>

        <view class="mt-20px px-12px">
          <u-button type="error" shape="circle" plain text="退出登录" @click="logout" />
        </view>
      </template>
    </template>

    <!-- 修改绑定手机号：后端当前不校验短信验证码，只校验格式与是否被占用 -->
    <u-popup v-model="phonePopup" mode="center" :border-radius="8">
      <view class="w-300px p-16px">
        <view class="mb-10px ft-16 ft-wt-600">
          修改绑定手机号
        </view>
        <view class="ft-14 text-ink-3">
          当前绑定：{{ phoneText }}
        </view>

        <view class="mt-8px rounded-4px border border-solid border-surface-2 px-10px">
          <u-input
            v-model="newPhone"
            type="number"
            :maxlength="11"
            placeholder="请输入新的手机号"
            :border="false"
          />
        </view>
        <view class="mt-8px ft-12 text-ink-3">
          修改后登录账号（用户名）会同步变更为新手机号，下次请用新号码登录。
        </view>

        <view class="mt-16px flex justify-end">
          <u-button size="mini" shape="circle" plain text="取消" @click="phonePopup = false" />
          <u-button
            class="ml-8px"
            type="primary"
            size="mini"
            shape="circle"
            text="确定"
            @click="submitPhone"
          />
        </view>
      </view>
    </u-popup>
  </view>
</template>
