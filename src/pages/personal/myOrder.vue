<script setup lang="ts">
import type { OrderPageVO, OrderStatus } from '@/api/order'

import type { Id } from '@/api/types'
/**
 * 我的订单（迁移自 `TJ_Project_Protal/src/pages/personal/myOrder.vue`）。
 *
 * 保留：
 *   - 状态筛选：全部 / 待支付 / 已支付 / 已关闭 / 已完成 / 已报名 / 已退款 —— 与 H5 的 tableBar 一致
 *     （后端 `OrderPageVO.status`：1 待支付、2 已支付、3 已关闭、4 已完成、5 已报名、6 已申请退款）；
 *   - 列表：`getOrderListes({ status, pageNo, pageSize })` → `PageDTO<OrderPageVO>`，z-paging 分页；
 *   - 金额用 `amountConversion`（单位分 → 元）、明细用订单自带的 `details[]`；
 *   - 取消订单 / 删除订单（含 H5 的确认弹窗文案）。
 *
 * 砍掉 / 改写（只减少或平台限制，不新增）：
 *   1. **支付不做**：小程序端要微信商户号 + `uni.requestPayment` 才能收款，而 H5 的「去支付」是跳它
 *      自己的收银台页（`/pay/payment`）。端上保留「去支付」按钮，但只弹一句说明、**绝不伪造支付成功**；
 *   2. 「查看订单」跳的订单详情页不在本次页面清单里（订单明细本来就整份在列表里）；
 *   3. 「评价课程」按迁移规范 §5 的「明确不做」砍掉（课程评价发表）；
 *   4. H5 的 `Paginator` 换成 z-paging 的触底分页（切 tab 由 `reload()` 把页码重置回第 1 页）。
 */
import { reactive, ref } from 'vue'
import { cancelOrder, delOrder, getOrderListes } from '@/api/order'
import { amountConversion } from '@/utils/tool'

import CardsTitle from './components/CardsTitle.vue'
import OrderCards from './components/OrderCards.vue'
import TableSwitch from './components/TableSwitch.vue'

definePage({
  style: {
    navigationBarTitleText: '我的订单',
  },
})

/** 顶部状态标签：与 H5 的 tableBar 逐项一致（0 仅用于「全部」这个前端概念） */
const tabs = [
  { id: 0, name: '全部' },
  { id: 1, name: '待支付' },
  { id: 2, name: '已支付' },
  { id: 3, name: '已关闭' },
  { id: 4, name: '已完成' },
  { id: 5, name: '已报名' },
  { id: 6, name: '已退款' },
]

/** 当前筛选：undefined 表示不传 status（= 全部） */
const params = reactive<{ status?: OrderStatus }>({ status: undefined })

const list = ref<OrderPageVO[]>([])
const paging = ref<ZPagingRef<OrderPageVO> | null>(null)

/** 切换状态：z-paging 的 reload 会清空列表并从第 1 页重新 query（H5 老代码漏了重置页码） */
function changeTable(id: number): void {
  params.status = id === 0 ? undefined : (id as OrderStatus)
  paging.value?.reload()
}

/** z-paging 的分页查询 */
async function queryList(pageNo: number, pageSize: number): Promise<void> {
  try {
    const res = await getOrderListes({ status: params.status, pageNo, pageSize })
    paging.value?.complete(res?.data?.list ?? [])
  }
  catch {
    // 拦截器已统一提示：交给 z-paging 的失败态（自带「点击重新加载」），不白屏
    paging.value?.complete(false)
  }
}

/** id 可用性判断：id 是 `Id`（雪花号是字符串），运行时仍可能给空串 / null */
const hasId = (id: Id | undefined | null): boolean => id !== undefined && id !== null && id !== ''

/**
 * 订单状态文案；6（已申请退款）时再按明细里的退款状态区分「已退款 / 退款中」。
 *
 * 注意：后端 `OrderPageVO` 有 `statusDesc` 字段（拼好的状态文案）。
 * H5 仍然自己 switch（`statusDesc` 是后加的字段，这里与 H5 保持同一份展示口径，不再引入第二种说法）。
 */
function orderStatus(item: OrderPageVO): string {
  switch (item.status) {
    case 1:
      return '待支付'
    case 2:
      return '已支付'
    case 3:
      return '已关闭'
    case 4:
      return '已完成'
    case 5:
      return '已报名'
    case 6: {
      const refunded = (item.details ?? []).some(detail => detail.refundStatus === 5)
      return refunded ? '已退款' : '退款中'
    }
    default:
      return '--'
  }
}

/** 去支付：端上不做支付，只给说明（见文件头注释，绝不伪造支付成功） */
function goPayment(): void {
  uni.showModal({
    title: '暂不支持支付',
    content: '小程序端暂不支持支付，请在网页端完成支付后再回到这里查看订单状态。',
    showCancel: false,
  })
}

/** 取消订单：确认弹窗文案与 H5 一致 */
function cancelOrderHandle(item: OrderPageVO): void {
  uni.showModal({
    title: '取消订单',
    content: '是否确认取消该订单吗？',
    success: (res) => {
      if (res.confirm)
        void cancelOrderAction(item)
    },
  })
}

async function cancelOrderAction(item: OrderPageVO): Promise<void> {
  if (!hasId(item.id))
    return

  try {
    await cancelOrder(item.id)
    // 与 H5 一致：取消成功后只把本地这一行置为「已关闭」，不重新拉列表
    item.status = 3
  }
  catch {
    // 拦截器已统一提示
  }
}

/** 删除订单：确认 / 取消文案与 H5 一致 */
function delOrderHandle(item: OrderPageVO): void {
  uni.showModal({
    title: '确认删除',
    content: '您确认删除该订单吗，点击确认将永久消失？',
    confirmText: '删除',
    success: (res) => {
      if (res.confirm) {
        void delOrderAction(item)
        return
      }
      // 与 H5 一致：点了取消也给一句提示
      uni.showToast({ title: '取消操作！', icon: 'none' })
    },
  })
}

async function delOrderAction(item: OrderPageVO): Promise<void> {
  if (!hasId(item.id))
    return

  try {
    await delOrder(item.id)
    // 删除成功后重新拉当前页（z-paging 会补上最新数据）
    paging.value?.reload()
    uni.showToast({ title: '订单删除成功', icon: 'none' })
  }
  catch {
    // 拦截器已统一提示
  }
}
</script>

<template>
  <z-paging
    ref="paging"
    v-model="list"
    paging-class="bg-surface"
    empty-view-text="暂无订单"
    @query="queryList"
  >
    <view class="p-12px">
      <!-- 状态筛选 -->
      <view class="page-card">
        <view class="mb-10px">
          <CardsTitle title="我的订单" />
        </view>
        <TableSwitch :data="tabs" @change-table="changeTable" />
      </view>

      <!-- 订单列表 -->
      <view v-for="item in list" :key="String(item.id)" class="page-card">
        <!-- 订单头：时间 + 订单号 -->
        <view class="fx-sb ft-12 text-ink-3">
          <text>{{ item.createTime || '--' }}</text>
          <text>订单号：{{ item.id ?? '--' }}</text>
        </view>

        <!-- 课程明细 -->
        <view class="mt-6px border-t border-solid border-surface-2 pt-4px">
          <OrderCards v-for="it in item.details ?? []" :key="String(it.id)" :data="it" />
          <view v-if="(item.details ?? []).length === 0" class="py-8px ft-14 text-ink-3">
            暂无课程信息
          </view>
        </view>

        <!-- 金额与状态 -->
        <view class="border-t border-solid border-surface-2 pt-6px ft-14">
          <view class="fx-sb py-2px">
            <text class="text-ink-3">订单金额</text>
            <text>{{ amountConversion(item.totalAmount) }}</text>
          </view>
          <view class="fx-sb py-2px">
            <text class="text-ink-3">实付金额</text>
            <text class="text-danger">{{ amountConversion(item.realAmount) }}</text>
          </view>
          <view class="fx-sb py-2px">
            <text class="text-ink-3">交易状态</text>
            <text>{{ orderStatus(item) }}</text>
          </view>
        </view>

        <!-- 操作 -->
        <view class="fx-al-ct mt-8px justify-end">
          <u-button
            v-if="item.status === 1"
            type="error"
            size="mini"
            shape="circle"
            plain
            text="取消订单"
            @click="cancelOrderHandle(item)"
          />
          <u-button
            v-if="item.status === 1"
            class="ml-8px"
            type="primary"
            size="mini"
            shape="circle"
            text="去支付"
            @click="goPayment"
          />
          <u-button
            v-if="item.status === 3 || item.status === 5"
            class="ml-8px"
            type="default"
            size="mini"
            shape="circle"
            plain
            text="删除订单"
            @click="delOrderHandle(item)"
          />
        </view>
      </view>
    </view>
  </z-paging>
</template>
