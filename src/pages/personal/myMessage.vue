<script setup lang="ts">
import type { MessageType, MessageVO } from '@/api/message'
/**
 * 我的消息 / 消息中心（迁移自 `TJ_Project_Protal/src/pages/personal/myMessage.vue`）。
 *
 * 保留：
 *   - 类型筛选：全部 + 系统/笔记/问答/其它通知 + 私信（类型文案直接取 api 层的 `MESSAGE_TYPE_TEXT`，
 *     顺序与 `user_inbox.type` 的 0~4 一一对应）；
 *   - 只看未读：对应消息接口的 `read=false` 参数（不勾选时不传该条件）；
 *   - 未读数来自后端的 `getUnreadCount()`，**不从当前页列表里数**（分页后数出来的只是本页未读）；
 *   - 标记已读 `readMessage(id)` / 全部已读 `readAllMessages()`，文案与 H5 一致；
 *   - 点击可跳转的消息按后端 `bizType` 定位落点（`QA` / `COURSE` / `LEARNING`）。
 *
 * 与 H5 的差异（平台适配，不是"少做"）：
 *   1. H5 用 `Paginator` 分页，端上换成 z-paging 的触底加载；
 *   2. `BIZ_ROUTE` 的路径换成本项目的页面路径（`/pages/askDetails/index` 等），映射语义不变；
 *   3. 「全部都读」的判据仍是 `unreadCount === 0` 时不发请求（后端幂等，但没必要连点）。
 */
import { onLoad } from '@dcloudio/uni-app'

import { ref, watch } from 'vue'
import { getMessagePage, getUnreadCount, MESSAGE_TYPE_TEXT, readAllMessages, readMessage } from '@/api/message'

import CardsTitle from './components/CardsTitle.vue'
import TableSwitch from './components/TableSwitch.vue'

definePage({
  style: {
    navigationBarTitleText: '我的消息',
  },
})

/** 「全部」标签的哨兵 id；type=0 是系统通知，不能拿 0 当全部（与 H5 一致） */
const ALL_TAB_ID = -1

/** 类型标签：顺序与 `user_inbox.type`（0~4）一致，文案取 api 层，避免各处再抄一份 */
const tabs = [
  { id: ALL_TAB_ID, name: '全部' },
  ...([0, 1, 2, 3, 4] as MessageType[]).map(type => ({
    id: type,
    name: MESSAGE_TYPE_TEXT[type],
  })),
]

/** 类型标签配色：只取语义色（H5 那支浅蓝是一次性色值，这里统一用 surface-2） */
const TYPE_CLASS: Record<MessageType, string> = {
  0: 'bg-surface-2 text-ink-2',
  1: 'bg-surface-2 text-main',
  2: 'bg-danger-soft text-danger',
  3: 'bg-surface-2 text-success',
  4: 'bg-surface-2 text-ink-2',
}

/** 当前类型筛选：undefined 表示全部（后端按「不过滤」处理） */
const typeFilter = ref<MessageType | undefined>(undefined)
/** 只看未读 */
const onlyUnread = ref(false)
/** 未读总数（后端接口给，与列表分页无关） */
const unreadCount = ref(0)

const list = ref<MessageVO[]>([])
const paging = ref<ZPagingRef<MessageVO> | null>(null)

const typeLabel = (type: MessageType): string => MESSAGE_TYPE_TEXT[type] ?? '消息'

/** 未读数：后端不可用时按 0 展示（不阻塞列表） */
async function loadUnread(): Promise<void> {
  try {
    const res = await getUnreadCount()
    unreadCount.value = Number(res?.data ?? 0)
  }
  catch {
    unreadCount.value = 0
  }
}

/** z-paging 的分页查询 */
async function queryList(pageNo: number, pageSize: number): Promise<void> {
  try {
    const res = await getMessagePage({
      type: typeFilter.value,
      // 勾选「只看未读」才传 read=false；不勾选时不传该条件
      read: onlyUnread.value ? false : undefined,
      pageNo,
      pageSize,
    })
    paging.value?.complete(res?.data?.list ?? [])
  }
  catch {
    // 拦截器已统一提示：交给 z-paging 的失败态（自带「点击重新加载」），不白屏
    paging.value?.complete(false)
  }
}

/** 切换类型：reload 会把页码重置回第 1 页，否则可能停在新条件下不存在的那一页 */
function changeType(id: number): void {
  typeFilter.value = id === ALL_TAB_ID ? undefined : (id as MessageType)
  paging.value?.reload()
}

watch(onlyUnread, () => {
  paging.value?.reload()
})

/**
 * 业务类型 → 页面落点（与 H5 的 `BIZ_ROUTE` 同义，路径换成本项目页面）。
 *
 * ⚠️ `NOTE` 故意不映射：笔记没有独立路由，而学习页读的是**课程 id**，
 * 直接映射会跳到"另一门课"，比不跳更糟（后端写通知时已把笔记落点翻译成 LEARNING）。
 */
const BIZ_ROUTE: Record<string, string> = {
  QA: '/pages/askDetails/index',
  COURSE: '/pages/classDetails/index',
  LEARNING: '/pages/learning/index',
}

/** 只有学习页需要「课程 id + 小节 id」两个值，第二个值由后端放在 `bizExt` 里（与 H5 一致） */
const BIZ_EXT_AS_SECTION: ReadonlySet<string> = new Set(['LEARNING'])

/**
 * 点击消息：先标记已读，再在能定位到业务时跳转。
 * 已读的不重复发请求，但**跳转照常生效**（否则同一条消息点第二次就没反应了）。
 */
async function openMessage(item: MessageVO): Promise<void> {
  if (!item.read) {
    try {
      await readMessage(item.id)
      paging.value?.reload()
      void loadUnread()
    }
    catch {
      // 拦截器已统一 toast；标记失败不影响跳转（导航才是点击的主诉求）
    }
  }

  const path = item.bizType ? BIZ_ROUTE[item.bizType] : undefined
  if (!path || item.bizId === undefined || item.bizId === null)
    return

  // id 只做字符串化，不做数值化：雪花号会被 Number() 截断
  let url = `${path}?id=${String(item.bizId)}`
  if (item.bizExt && item.bizType && BIZ_EXT_AS_SECTION.has(item.bizType)) {
    url += `&sectionId=${String(item.bizExt)}`
  }
  uni.navigateTo({ url })
}

/** 全部已读提交标志：防重复点击 */
const markingAll = ref(false)

async function markAllRead(): Promise<void> {
  if (markingAll.value || unreadCount.value === 0)
    return

  markingAll.value = true
  try {
    await readAllMessages()
    paging.value?.reload()
    await loadUnread()
    uni.showToast({ title: '已全部标记为已读', icon: 'none' })
  }
  catch {
    // 拦截器已统一 toast
  }
  finally {
    markingAll.value = false
  }
}

onLoad(() => {
  // 列表由 z-paging 自己拉起，这里只补未读数
  void loadUnread()
})
</script>

<template>
  <z-paging
    ref="paging"
    v-model="list"
    paging-class="bg-surface"
    empty-view-text="暂无消息"
    @query="queryList"
  >
    <view class="p-12px">
      <!-- 头部：未读数 + 全部已读（H5 的文案） -->
      <view class="page-card">
        <CardsTitle title="消息中心">
          <view class="fx-al-ct ft-14">
            <!-- 拆成三个 text 而不是嵌套插值：小程序对文本节点里的空格处理与 H5 不一致 -->
            <text class="text-ink-3">未读</text>
            <text class="mx-4px text-danger">{{ unreadCount }}</text>
            <text class="text-ink-3">条</text>
          </view>
          <text
            class="ml-10px"
            :class="unreadCount === 0 ? 'text-ink-4' : 'text-main'"
            @click="markAllRead"
          >
            全部已读
          </text>
        </CardsTitle>
      </view>

      <view class="mt-10px">
        <TableSwitch :data="tabs" @change-table="changeType" />
      </view>

      <!-- 只看未读：对应消息接口的 read=false 参数 -->
      <view class="fx-al-ct mt-10px justify-end">
        <text class="mr-6px ft-14 text-ink-3">只看未读</text>
        <u-switch v-model="onlyUnread" size="18" />
      </view>
    </view>

    <!-- 消息列表 -->
    <view
      v-for="item in list"
      :key="String(item.id)"
      class="page-card"
      @click="openMessage(item)"
    >
      <view class="fx-al-ct">
        <!-- 未读标记 -->
        <view
          class="mr-6px h-8px w-8px shrink-0 rounded-full"
          :class="item.read ? 'bg-transparent' : 'bg-danger'"
        />
        <text
          class="mr-6px shrink-0 rounded-2px px-6px ft-12"
          :class="TYPE_CLASS[item.type]"
        >
          {{ typeLabel(item.type) }}
        </text>
        <text
          class="text-ellipsis-1 min-w-0 flex-1 ft-16"
          :class="item.read ? 'text-ink-2' : 'ft-wt-600 text-ink'"
        >
          {{ item.title }}
        </text>
      </view>

      <view class="mt-6px text-ellipsis-2 ft-14 text-ink-3">
        {{ item.content }}
      </view>

      <view class="fx-sb mt-6px ft-12 text-ink-3">
        <text v-if="item.senderName">来自：{{ item.senderName }}</text>
        <text v-else />
        <text>{{ item.createTime }}</text>
      </view>
    </view>
  </z-paging>
</template>
