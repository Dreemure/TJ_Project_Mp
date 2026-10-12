<script setup lang="ts">
import type { CouponVO } from '@/api/class'

/**
 * 我的优惠券（迁移自 `TJ_Project_Protal/src/pages/personal/myCoupon.vue`）。
 *
 * 保留：
 *   - 状态切换：未使用(1) / 已使用(2) / 已过期(3)，与后端 `UserCouponQuery.status` 的取值一致；
 *   - 券列表：`getMyCoupon({ status, pageNo, pageSize })` → `PageDTO<CouponVO>`，z-paging 分页；
 *   - 规则文案：后端不返回，沿用 H5 的做法用 `formatRule` 按折扣类型现算。
 *
 * 砍掉（只减少，不新增）：
 *   1. 「兑换优惠券」弹窗（`exchangeCoupon`）：需要一个券码输入弹窗，
 *      端上只保留「看券 + 去使用」；
 *   2. 「优惠券使用说明」入口：说明页本身在迁移规范 §5 的「明确不做」清单里。
 */
import { ref } from 'vue'
import { formatRule, getMyCoupon } from '@/api/class'

import CardsTitle from './components/CardsTitle.vue'
import CouponCards from './components/CouponCards.vue'
import TableSwitch from './components/TableSwitch.vue'

definePage({
  style: {
    navigationBarTitleText: '我的优惠券',
  },
})

/** 券条目 = 后端 `CouponVO` + 页面现算的 `rule`（与 H5 的 `CouponItem` 一致） */
type CouponItem = CouponVO & { rule: string }

/** 顶部状态标签：与 H5 的 tableBar 完全一致 */
const tabs = [
  { id: 1, name: '未使用' },
  { id: 2, name: '已使用' },
  { id: 3, name: '已过期' },
]

/** 当前状态：1 未使用 / 2 已使用 / 3 已过期（后端 status 必填） */
const actId = ref(1)

const list = ref<CouponItem[]>([])
const paging = ref<ZPagingRef<CouponItem> | null>(null)

/** 切换状态：交给 z-paging 的 reload 重新从第 1 页拉（它会把 pageNo 重置回 1） */
function changeTable(id: number): void {
  actId.value = id
  paging.value?.reload()
}

/** z-paging 的分页查询 */
async function queryList(pageNo: number, pageSize: number): Promise<void> {
  try {
    const res = await getMyCoupon({ status: actId.value, pageNo, pageSize })
    // data 为 null 时给空数组（H5 老代码直接 forEach 会抛），后端不可用时走 z-paging 的空态
    const rows: CouponItem[] = (res?.data?.list ?? []).map(item => ({
      ...item,
      rule: formatRule(item),
    }))
    paging.value?.complete(rows)
  }
  catch {
    // 拦截器已统一提示：交给 z-paging 的失败态（自带「点击重新加载」），不白屏
    paging.value?.complete(false)
  }
}
</script>

<template>
  <z-paging
    ref="paging"
    v-model="list"
    paging-class="bg-surface"
    empty-view-text="暂无优惠券"
    @query="queryList"
  >
    <view class="p-12px">
      <view class="page-card">
        <view class="mb-10px">
          <CardsTitle title="我的优惠券" />
        </view>
        <TableSwitch :data="tabs" @change-table="changeTable" />
      </view>

      <view class="pt-4px">
        <CouponCards
          v-for="item in list"
          :key="String(item.id)"
          :data="item"
          :type="actId"
        />
      </view>
    </view>
  </z-paging>
</template>
