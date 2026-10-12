<script setup lang="ts">
import type { CommentPayload } from './types'

/**
 * 回复框（移植自 H5 `pages/ask/components/ReplayForm.vue`）。
 *
 * 只收集「内容 + 是否匿名」，点「评论」后 emit 给父页面去提交（提交逻辑留在 askDetails 里，
 * 与用户端一致）。差异：PrimeVue 的 Textarea / Checkbox → uview-pro 的
 * `u-textarea` / `u-checkbox`；头像兜底改成 `|| 默认图`（小程序里没有 `:onerror`）。
 */
import { computed, ref } from 'vue'

import { useUserStore } from '@/stores/user'

const props = withDefaults(
  defineProps<{
    /** 被回复人昵称，用于 placeholder */
    name?: string
  }>(),
  { name: '' },
)

const emit = defineEmits<{ (e: 'commentHandle', payload: CommentPayload): void }>()

const userStore = useUserStore()

const description = ref('')
const anonymity = ref(false)

/** 内容非空才能提交（用户端的 isSend 规则） */
const isSend = computed(() => description.value.trim() !== '')

function answerHandle(): void {
  if (!isSend.value)
    return
  emit('commentHandle', { content: description.value, anonymity: anonymity.value })
  // 提交后清空，父页面负责真正的请求
  description.value = ''
  anonymity.value = false
}
</script>

<template>
  <view class="replay-form">
    <view class="fx-al-ct">
      <image
        v-if="userStore.userInfo.icon"
        class="mr-8px h-24px w-24px shrink-0 rounded-full"
        :src="userStore.userInfo.icon"
        mode="aspectFill"
      />
      <view class="fx-1 min-w-0">
        <u-textarea
          v-model="description"
          :maxlength="500"
          height="180"
          count
          border="surround"
          :placeholder="`回复：${props.name}`"
        />
        <view class="fx-sb fx-al-ct mt-8px">
          <u-checkbox v-model="anonymity">
            <text class="ft-14">匿名</text>
          </u-checkbox>
          <u-button type="primary" size="small" :disabled="!isSend" @click="answerHandle">
            评论
          </u-button>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* 用户端是白色圆角卡片，小程序里回复框嵌在回答卡片内部，用浅底区分层级 */
.replay-form {
  padding: 10px;
  margin-bottom: 10px;
  background-color: var(--color-background5);
  border-radius: 8px;
}
</style>
