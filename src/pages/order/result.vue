<script setup lang="ts">
import type { OrderView } from '@/api/order'
import { onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { isWeixinMiniProgram } from '@/api/auth'
import { fetchOrder, formatOrderAmount, isCompletedOrder, ORDER_STATUS, orderStatusLabel } from '@/api/order'
import { applyMiniAppPay, queryPayResult, requestPayment } from '@/api/pay'
import NavBar from '@/components/NavBar.vue'
import SignInRequired from '@/components/SignInRequired.vue'
import { isLocalH5Preview } from '@/preview/mode'
import { setPreviewOrderStatus } from '@/preview/orders'
import { useUserStore } from '@/stores/user'

/**
 * TODO(订阅消息)：课程开课 / 订单状态提醒需要后端提供微信订阅消息模板 id。
 *
 * <p>`uni.requestSubscribeMessage({ tmplIds })` 必须由用户**点击**同步触发，
 * 且模板 id 由微信公众平台申请、后端下发时引用；当前仓库没有模板 id，
 * 所以这里不编造、也不在支付/报名成功后静默调用（静默调用会直接失败）。
 * 拿到 id 后：在“支付成功 / 报名成功”区域加一个“订阅提醒”按钮，由用户点击授权，
 * 模板 id 与业务场景的映射放到 `config/`，不要散落在页面里。
 */

const user = useUserStore()
const id = ref('')
const order = ref<OrderView>()
const loading = ref(false)
const spending = ref(false)
const checking = ref(false)
const loadError = ref('')
const paymentMessage = ref('')
const paymentFailed = ref(false)
const canPay = isLocalH5Preview || isWeixinMiniProgram()
let active = true

const completed = computed(() => order.value ? isCompletedOrder(order.value.status) : false)
const pending = computed(() => order.value?.status === ORDER_STATUS.PENDING_PAY)
const heading = computed(() => {
  const current = order.value
  if (!current)
    return ''
  if (current.status === ORDER_STATUS.ENROLLED)
    return '报名成功'
  if (completed.value)
    return '支付成功'
  return orderStatusLabel(current)
})

onLoad((query) => {
  id.value = query?.id ?? ''
})
onShow(() => {
  if (!spending.value)
    void loadOrder()
})
onUnload(() => {
  active = false
})

async function loadOrder(): Promise<void> {
  if (!user.canViewAccount || loading.value)
    return
  if (!id.value) {
    loadError.value = '未找到订单编号'
    return
  }

  loadError.value = ''
  loading.value = true
  try {
    order.value = await fetchOrder(id.value)
    if (!pending.value)
      paymentMessage.value = ''
  }
  catch (error) {
    loadError.value = error instanceof Error ? error.message : '订单状态加载失败'
  }
  finally {
    loading.value = false
  }
}

async function waitForPayment(): Promise<void> {
  checking.value = true
  try {
    for (let attempt = 0; attempt < 4; attempt++) {
      if (attempt > 0)
        await new Promise<void>(resolve => setTimeout(resolve, 900))
      if (!active)
        return

      const result = await queryPayResult(id.value)
      const status = result.orderStatus
      const finished = isCompletedOrder(status) || status === ORDER_STATUS.CLOSED || status === ORDER_STATUS.REFUNDING
      if (finished && order.value) {
        order.value = { ...order.value, status: result.orderStatus, message: '', payTime: result.paySuccessTime }
        return
      }
    }
    if (active)
      paymentMessage.value = '支付结果确认中，可刷新状态或稍后在订单详情查看。'
  }
  catch {
    if (active)
      paymentMessage.value = '暂未查到支付结果，请稍后刷新订单状态。'
  }
  finally {
    checking.value = false
  }
}

async function pay(): Promise<void> {
  if (!canPay || !pending.value || spending.value)
    return

  spending.value = true
  paymentFailed.value = false
  paymentMessage.value = ''
  try {
    if (isLocalH5Preview) {
      order.value = setPreviewOrderStatus(id.value, ORDER_STATUS.PAID)
      return
    }

    const prepay = await applyMiniAppPay(id.value)
    if (!active)
      return
    await requestPayment(prepay.payParams)
    await waitForPayment()
  }
  catch (error) {
    const message = error instanceof Error ? error.message : '暂时无法发起支付'
    paymentMessage.value = message
    paymentFailed.value = message !== '已取消支付'
  }
  finally {
    spending.value = false
  }
}

function openDetail(): void {
  const pages = getCurrentPages()
  if (pages[pages.length - 2]?.route === 'pages/order/detail') {
    uni.navigateBack()
    return
  }
  uni.redirectTo({ url: `/pages/order/detail?id=${encodeURIComponent(id.value)}` })
}

function openLearning(): void {
  uni.redirectTo({ url: '/pages/learning/index' })
}
</script>

<template>
  <view class="page pb-38rpx">
    <NavBar title="报名与支付" />
    <view class="mx-auto max-w-36rem px-28rpx pt-26rpx">
      <SignInRequired v-if="!user.canViewAccount" message="登录后可查看订单状态" />
      <view v-else-if="loadError || !order" class="rounded-24rpx bg-surface px-26rpx py-56rpx text-center">
        <text class="block text-28rpx text-ink-2">{{ loadError || '正在查询订单…' }}</text>
        <button
          v-if="loadError && id"
          class="mx-auto mt-18rpx w-fit rounded-full bg-surface-2 px-28rpx text-26rpx text-ink"
          @click="loadOrder"
        >
          重新查询
        </button>
      </view>

      <view v-else class="rounded-28rpx bg-surface px-30rpx py-48rpx text-center">
        <view
          class="fx-ct mx-auto h-112rpx w-112rpx rounded-full text-44rpx font-700"
          :class="completed ? 'bg-[#e6f5ec] text-[#246748]' : 'bg-[#fff1e7] text-[#923c22]'"
          aria-hidden="true"
        >
          {{ completed ? '✓' : pending ? '待' : '单' }}
        </view>
        <text class="mt-24rpx block text-42rpx text-ink font-700">{{ checking ? '确认支付结果中' : heading }}</text>
        <text class="mt-8rpx block text-38rpx text-danger font-700">{{ formatOrderAmount(order.realAmount) }}</text>
        <text v-if="isLocalH5Preview" class="mt-12rpx block text-24rpx text-ink-2">H5 本地演示 · 模拟支付</text>
        <text v-else-if="pending && !canPay" class="mt-12rpx block text-25rpx text-ink-2">请在微信小程序中完成支付。</text>
        <text v-if="completed" class="mt-14rpx block text-26rpx text-ink-2">课程已加入「我的课程」。</text>
        <text
          v-if="paymentMessage"
          class="mt-16rpx block text-26rpx"
          :class="paymentFailed ? 'text-danger' : 'text-ink-2'"
        >
          {{ paymentMessage }}
        </text>
        <view class="mt-34rpx flex flex-wrap gap-16rpx">
          <button
            class="h-80rpx min-w-200rpx flex-1 rounded-full bg-surface-2 px-20rpx text-28rpx text-ink disabled:op-55"
            :disabled="spending"
            @click="openDetail"
          >
            查看订单
          </button>
          <button v-if="completed" class="btn-accent min-w-200rpx flex-1 px-20rpx" @click="openLearning">
            开始学习
          </button>
          <button
            v-else-if="pending && canPay"
            class="btn-accent min-w-200rpx flex-1 px-20rpx disabled:op-55"
            :loading="spending"
            :disabled="spending || loading"
            @click="pay"
          >
            {{ isLocalH5Preview ? '模拟支付' : '微信支付' }}
          </button>
        </view>
        <button
          v-if="pending"
          class="mx-auto mt-12rpx w-fit px-18rpx text-26rpx text-ink-2 disabled:op-55"
          :disabled="loading || spending"
          @click="loadOrder"
        >
          刷新订单状态
        </button>
      </view>
    </view>
  </view>
</template>
