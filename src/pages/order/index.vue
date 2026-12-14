<script setup lang="ts">
import type { OrderStatus, OrderView } from '@/api/order'
import { onLoad, onPullDownRefresh, onReachBottom, onShow } from '@dcloudio/uni-app'
import { ref } from 'vue'
import { fetchOrders, formatOrderAmount, ORDER_STATUS, orderStatusLabel, parseOrderStatus } from '@/api/order'
import NavBar from '@/components/NavBar.vue'
import OrderCourseRow from '@/components/OrderCourseRow.vue'
import SignInRequired from '@/components/SignInRequired.vue'
import TjLoading from '@/components/TjLoading.vue'
import { isLocalH5Preview } from '@/preview/mode'
import { useUserStore } from '@/stores/user'
import { formatTime } from '@/utils/datetime'

definePage({ style: { enablePullDownRefresh: true } })

const user = useUserStore()
const filters: { label: string, status?: OrderStatus }[] = [
  { label: '全部' },
  { label: '待支付', status: ORDER_STATUS.PENDING_PAY },
  { label: '已报名', status: ORDER_STATUS.ENROLLED },
  { label: '已支付', status: ORDER_STATUS.PAID },
  { label: '已完成', status: ORDER_STATUS.FINISHED },
  { label: '已关闭', status: ORDER_STATUS.CLOSED },
  { label: '退款中', status: ORDER_STATUS.REFUNDING },
]

const selected = ref<OrderStatus>()
const orders = ref<OrderView[]>([])
const pageNo = ref(0)
const hasMore = ref(false)
const loading = ref(false)
const errorMessage = ref('')
let requestVersion = 0

onLoad((query) => {
  selected.value = parseOrderStatus(query?.status)
})
onShow(() => void loadOrders(true))
onReachBottom(() => {
  if (hasMore.value && !errorMessage.value)
    void loadOrders()
})
onPullDownRefresh(async () => {
  try {
    await loadOrders(true)
  }
  finally {
    uni.stopPullDownRefresh()
  }
})

async function loadOrders(reset = false): Promise<void> {
  if (!user.canViewAccount) {
    requestVersion++
    orders.value = []
    loading.value = false
    return
  }
  if (loading.value && !reset)
    return

  const version = ++requestVersion
  loading.value = true
  errorMessage.value = ''
  try {
    const data = await fetchOrders(selected.value, reset ? 1 : pageNo.value + 1)
    if (version !== requestVersion)
      return

    orders.value = reset ? data.list : [...orders.value, ...data.list]
    pageNo.value = data.pageNo
    hasMore.value = data.pageNo * data.pageSize < data.total
  }
  catch (error) {
    if (version === requestVersion)
      errorMessage.value = error instanceof Error ? error.message : '订单加载失败，请重试'
  }
  finally {
    if (version === requestVersion)
      loading.value = false
  }
}

function selectStatus(status?: OrderStatus): void {
  if (selected.value === status)
    return
  selected.value = status
  orders.value = []
  pageNo.value = 0
  hasMore.value = false
  void loadOrders(true)
}

function openOrder(id: string, result = false): void {
  const page = result ? 'result' : 'detail'
  uni.navigateTo({ url: `/pages/order/${page}?id=${encodeURIComponent(id)}` })
}

function browseCourses(): void {
  uni.switchTab({ url: '/pages/category/index' })
}
</script>

<template>
  <view class="page pb-36rpx">
    <NavBar title="我的订单" />
    <SignInRequired v-if="!user.canViewAccount" message="登录后可查看课程订单和报名记录" />
    <template v-else>
      <view class="bg-surface">
        <scroll-view scroll-x :show-scrollbar="false" class="mx-auto max-w-36rem whitespace-nowrap">
          <view class="inline-flex items-center gap-12rpx px-24rpx py-13rpx">
            <button
              v-for="filter in filters"
              :key="filter.label"
              class="shrink-0 rounded-full px-22rpx py-5rpx text-26rpx"
              :class="selected === filter.status ? 'bg-[#ffeee7] text-[#a13c25] font-700' : 'text-ink-2'"
              @click="selectStatus(filter.status)"
            >
              {{ filter.label }}
            </button>
          </view>
        </scroll-view>
      </view>

      <view class="mx-auto max-w-36rem px-28rpx pt-22rpx">
        <text v-if="isLocalH5Preview" class="mb-18rpx block text-23rpx text-ink-2">此设备的 H5 演示订单</text>
        <view v-for="order in orders" :key="order.id" class="mb-20rpx rounded-24rpx bg-surface px-24rpx">
          <view class="fx-between gap-10rpx border-b border-border py-18rpx" @click="openOrder(order.id)">
            <text class="text-24rpx text-ink-2">{{ formatTime(order.createTime) }}</text>
            <text
              class="text-25rpx font-600"
              :class="order.status === ORDER_STATUS.PENDING_PAY ? 'text-[#a13c25]' : 'text-ink'"
            >
              {{ orderStatusLabel(order) }}
            </text>
          </view>
          <OrderCourseRow
            v-if="order.details[0]"
            :course-id="order.details[0].courseId"
            :name="order.details[0].name"
            :cover-url="order.details[0].coverUrl"
            :price="order.details[0].price"
            :summary="order.details.length > 1 ? `共 ${order.details.length} 门课程` : undefined"
            @click="openOrder(order.id)"
          />
          <view class="fx-between flex-wrap gap-12rpx border-t border-border py-16rpx">
            <text class="text-26rpx text-ink-2">
              合计 <text class="ml-5rpx text-danger font-700">{{ formatOrderAmount(order.realAmount) }}</text>
            </text>
            <view class="flex gap-12rpx">
              <button class="rounded-full bg-surface-2 px-22rpx py-3rpx text-24rpx text-ink" @click="openOrder(order.id)">
                查看订单
              </button>
              <button
                v-if="order.status === ORDER_STATUS.PENDING_PAY"
                class="rounded-full bg-[#fff0ea] px-22rpx py-3rpx text-24rpx text-[#a13c25] font-600"
                @click="openOrder(order.id, true)"
              >
                去支付
              </button>
            </view>
          </view>
        </view>

        <view v-if="loading" :class="orders.length ? 'py-20rpx text-center' : 'rounded-24rpx bg-surface'">
          <TjLoading :variant="orders.length ? 'inline' : 'page'" text="正在加载订单…" />
        </view>
        <view v-else-if="errorMessage" class="py-28rpx text-center">
          <text class="mb-14rpx block text-26rpx text-ink-2">{{ errorMessage }}</text>
          <button class="mx-auto w-fit rounded-full bg-surface px-28rpx text-26rpx text-ink" @click="loadOrders(!orders.length)">
            重新加载
          </button>
        </view>
        <view v-else-if="!orders.length" class="rounded-24rpx bg-surface px-28rpx py-68rpx text-center">
          <text class="mb-10rpx block text-32rpx text-ink font-700">暂无{{ selected ? '此状态的' : '' }}订单</text>
          <button class="mx-auto mt-24rpx w-fit rounded-full bg-surface-2 px-28rpx text-26rpx text-ink" @click="browseCourses">
            浏览课程
          </button>
        </view>
        <button v-else-if="hasMore" class="mx-auto my-12rpx w-fit rounded-full bg-surface px-28rpx text-26rpx text-ink" @click="loadOrders()">
          加载更多
        </button>
      </view>
    </template>
  </view>
</template>
