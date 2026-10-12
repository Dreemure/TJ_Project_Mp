<script setup lang="ts">
import type { NoteVO } from '@/api/notes'

import type { Id } from '@/api/types'
/**
 * 学习页笔记模块（移植自 H5 `pages/learning/components/Note.vue`）。
 *
 * 保留用户端的全部交互：我的 / 全部切换、新增 / 编辑、匿名（私密）勾选、采集 / 取消采集、
 * 点赞、删除，以及「mm:ss」的播放时间点展示。
 *
 * 与用户端的差异：
 *   1. PrimeVue 的 Textarea / Checkbox → uview-pro 的 `u-textarea` / `u-checkbox`；
 *   2. 列表改成 z-paging（`pageNo` / `pageSize` + `PageDTO` 契约，替代用户端 pageSize=1000 的一次性拉取）；
 *   3. `NoteVO` 里没有 `liked` / `likedTimes` 字段（点赞状态在 tj-remark），
 *      所以点赞态用 `getLikedNoteIds` 批量校正后本地维护，且**不显示点赞数**（接口层没有这个契约）；
 *   4. 删除前加一次 `uni.showModal` 确认：移动端误触成本高，属于平台交互适配。
 */
import { computed, ref, watch } from 'vue'
import {
  addNotes,
  delNote,
  getAllNotes,
  getLikedNoteIds,
  likeNote,
  notesGathers,
  unNotesGathers,
  updateNotes,
} from '@/api/notes'
import { sameId } from '@/api/types'
import { useUserStore } from '@/stores/user'

/** 笔记项：接口的 `NoteVO` + 本地维护的点赞态（接口不返回点赞状态） */
interface NoteItem extends NoteVO {
  liked?: boolean
}

const props = withDefaults(
  defineProps<{
    courseId?: Id
    /** 章 id：NoteFormDTO 必填，从目录里反查出来 */
    chapterId?: Id
    /** 小节 id：NoteFormDTO 必填，同时决定列表取哪一节 */
    sectionId?: Id
    /**
     * 当前播放位置（秒），新增笔记时记录为 noteMoment。
     * 小程序端没有播放器，固定 0（与用户端「从头开始记笔记」等价，字段本身仍然必传）。
     */
    currentTime?: number
  }>(),
  {
    courseId: '',
    chapterId: '',
    sectionId: '',
    currentTime: 0,
  },
)

const userStore = useUserStore()

/** 1 我的笔记，2 全部笔记 */
const actIndex = ref(1)
const content = ref('')
/** 是否私密（用户端文案叫「私密」，绑定在复选框上） */
const isPrivate = ref(false)
/** 编辑中的笔记 id，为空表示新增 */
const editId = ref<Id>()

/** 保存按钮是否可用（用户端同样是「内容非空」） */
const isSend = computed(() => content.value.trim() !== '')

const pagingRef = ref<ZPagingRef<NoteItem>>()
/** z-paging 的 v-model 列表 */
const list = ref<NoteItem[]>([])
const loadFailed = ref(false)

const emptyText = computed(() => (loadFailed.value ? '加载失败，请检查后端服务' : '暂无笔记～'))

/**
 * 拉一页笔记（z-paging 的 @query）。
 * 后端未启动时接口会失败：这里把列表置空并标记失败，页面显示空状态而不是白屏。
 */
async function queryNotes(pageNo: number, pageSize: number): Promise<void> {
  loadFailed.value = false
  try {
    const res = await getAllNotes({
      pageNo,
      pageSize,
      isAsc: false,
      // 未选中任何小节时传 0：这是「查不到」的哨兵值，不是业务 id（与用户端一致）
      sectionId: props.sectionId === '' ? 0 : props.sectionId,
      courseId: props.courseId === '' ? 0 : props.courseId,
      sortBy: '',
      onlyMine: actIndex.value === 1,
    })
    const page = res?.data
    const rows: NoteItem[] = (page?.list ?? []).map(item => ({ ...item }))
    // 先批量取点赞态再交给 z-paging：交出去之后 rows 就是列表里的原始对象，
    // 那时再改 `item.liked` 不会触发视图更新（改的不是响应式代理）
    await syncLikedState(rows)
    pagingRef.value?.completeByTotal(rows, page?.total ?? 0)
  }
  catch {
    // 拦截器已统一 toast，这里保证不白屏
    loadFailed.value = true
    pagingRef.value?.completeByTotal([], 0)
  }
}

/**
 * 批量校正本页笔记的点赞态。
 *
 * 为什么单独问一次：`NoteVO` 没有 `liked` 字段，点赞状态存在 tj-remark，
 * 只能拿当前页的 id 批量查（用户端也是这么做的）。失败时忽略，不影响列表展示。
 */
async function syncLikedState(rows: NoteItem[]): Promise<void> {
  const ids = rows.map(item => String(item.id))
  if (ids.length === 0)
    return
  try {
    const res = await getLikedNoteIds(ids)
    const liked = (res?.data ?? []).map(id => String(id))
    rows.forEach((item) => {
      item.liked = liked.includes(String(item.id))
    })
  }
  catch {
    // 点赞态拿不到就先不标，不打扰用户
  }
}

/** 小节 / tab 变化后重新从第一页拉（用户端是 watch sectionId 触发） */
watch(
  [() => props.sectionId, actIndex],
  () => {
    pagingRef.value?.reload()
  },
)

/** 切换「我的笔记 / 全部笔记」 */
function activeHandle(value: number): void {
  actIndex.value = value
}

/** 秒 → mm:ss（用户端修过的补零写法） */
function momentText(seconds?: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/** 编辑态：把内容填回输入框，保存时走 updateNotes */
function editNoteHandle(item: NoteItem): void {
  content.value = item.content
  isPrivate.value = Boolean(item.isPrivate)
  editId.value = item.id
}

/** 保存（新增 / 编辑）：NoteFormDTO 的 five 个字段在后端都是 @NotNull，缺一个就会 400 */
async function submitForm(): Promise<void> {
  if (!isSend.value)
    return
  if (props.courseId === '' || props.chapterId === '' || props.sectionId === '') {
    // 目录还没选中小节时直接提示，不发注定失败的请求
    uni.showToast({ title: '请先在目录里选择小节', icon: 'none' })
    return
  }

  const base = {
    content: content.value,
    noteMoment: Math.floor(Number(props.currentTime) || 0),
    isPrivate: isPrivate.value,
    courseId: props.courseId,
    chapterId: props.chapterId,
    sectionId: props.sectionId,
  }

  try {
    const res = editId.value
      ? await updateNotes({ ...base, id: editId.value })
      : await addNotes(base)
    if (res?.code === 200) {
      uni.showToast({ title: editId.value ? '笔记修改成功' : '笔记保存成功', icon: 'none' })
      content.value = ''
      isPrivate.value = false
      editId.value = undefined
      pagingRef.value?.reload()
    }
  }
  catch {
    // 拦截器已统一 toast
  }
}

/** 采集 / 取消采集（用户端修过的分支：先按 isGathered 决定调哪个接口） */
async function gathersHandle(item: NoteItem): Promise<void> {
  const gathered = Boolean(item.isGathered)
  try {
    const res = gathered ? await unNotesGathers(item.id) : await notesGathers(item.id)
    if (res?.code === 200) {
      item.isGathered = !gathered
      if (!gathered) {
        uni.showToast({ title: '笔记采集成功！', icon: 'none' })
        pagingRef.value?.reload()
      }
    }
  }
  catch {
    // 拦截器已统一 toast
  }
}

/** 点赞 / 取消点赞：同一接口用 liked 区分（`POST /remark/v2/likes`，bizType=NOTE） */
async function likedHandle(item: NoteItem): Promise<void> {
  const liked = !item.liked
  try {
    const res = await likeNote(item.id, liked)
    if (res?.code === 200) {
      // NoteVO 不带点赞数（接口层没有这个契约），所以只切状态、不显示数字
      item.liked = liked
    }
  }
  catch {
    // 拦截器已统一 toast
  }
}

/** 删除我的笔记（移动端先确认一次，再发请求） */
function delNoteHandle(item: NoteItem): void {
  uni.showModal({
    title: '提示',
    content: '确定删除这条笔记吗？',
    success: (res) => {
      if (!res.confirm)
        return
      void doDelNote(item)
    },
  })
}

async function doDelNote(item: NoteItem): Promise<void> {
  try {
    const res = await delNote(item.id)
    if (res?.code === 200) {
      uni.showToast({ title: '笔记删除成功', icon: 'none' })
      pagingRef.value?.reload()
    }
  }
  catch {
    // 拦截器已统一 toast
  }
}

/** 只有自己的笔记才显示编辑 / 删除：authorId 与 store 里的用户 id 都可能是字符串或数字 */
function isMine(item: NoteItem): boolean {
  return Boolean(userStore.userInfo.id) && sameId(userStore.userInfo.id, item.authorId)
}
</script>

<template>
  <view class="fx-fd-col">
    <!-- 我的 / 全部 -->
    <view class="fx-ct my-10px">
      <view class="segmented">
        <text
          class="segmented-item"
          :class="actIndex === 1 ? 'segmented-item--active' : ''"
          @click="activeHandle(1)"
        >
          我的笔记
        </text>
        <text
          class="segmented-item"
          :class="actIndex === 2 ? 'segmented-item--active' : ''"
          @click="activeHandle(2)"
        >
          全部笔记
        </text>
      </view>
    </view>

    <!-- 笔记列表：z-paging（下拉刷新 + 触底加载） -->
    <view class="list-area">
      <z-paging
        ref="pagingRef"
        v-model="list"
        :fixed="false"
        :auto-full-height="false"
        :default-page-size="10"
        :empty-view-text="emptyText"
        @query="queryNotes"
      >
        <view v-for="item in list" :key="item.id" class="note-item">
          <view class="fx-sb fx-al-ct">
            <view class="fx-al-ct min-w-0">
              <image
                v-if="item.authorIcon"
                class="mr-8px h-20px w-20px rounded-full"
                :src="item.authorIcon"
                mode="aspectFill"
              />
              <text class="ft-12 ft-cl-des text-ellipsis-1">{{ item.authorName || '匿名' }}</text>
            </view>
            <text class="ml-10px shrink-0 ft-12 ft-cl-des"> {{ momentText(item.noteMoment) }} </text>
          </view>

          <view class="mt-6px ft-14 leading-22px">
            {{ item.content }}
          </view>

          <view class="fx-sb fx-al-ct mt-8px pb-10px divider-b">
            <text class="ft-12 ft-cl-des">{{ item.createTime }}</text>
            <view class="fx-al-ct ft-12 ft-cl-2">
              <template v-if="isMine(item)">
                <text class="action" @click="editNoteHandle(item)">编辑</text>
                <text class="action" @click="delNoteHandle(item)">删除</text>
              </template>
              <text v-else class="action" @click="gathersHandle(item)">
                {{ item.isGathered ? '已采集' : '采集' }}
              </text>
              <text class="action" :class="item.liked ? 'text-main' : ''" @click="likedHandle(item)">
                {{ item.liked ? '已赞' : '点赞' }}
              </text>
            </view>
          </view>
        </view>
      </z-paging>
    </view>

    <!-- 新增 / 编辑笔记 -->
    <view class="mt-10px bg-surface-5 p-10px rounded-8px">
      <u-textarea
        v-model="content"
        :maxlength="500"
        height="200"
        count
        border="surround"
        placeholder="请输入笔记内容"
      />
      <view class="fx-sb fx-al-ct mt-10px">
        <view class="fx-al-ct">
          <u-checkbox v-model="isPrivate">
            <text class="ft-14">私密</text>
          </u-checkbox>
        </view>
        <u-button type="primary" size="small" :disabled="!isSend" @click="submitForm">
          {{ editId ? '保存修改' : '保存' }}
        </u-button>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* 列表区固定高度：z-paging 用 fixed=false 时需要父容器给出高度，页面其余部分照常滚动 */
.list-area {
  height: 60vh;
}

/* 「我的 / 全部」分段切换（用户端是一个 204px 的圆角胶囊） */
.segmented {
  display: flex;
  align-items: center;
  width: 204px;
  height: 32px;
  overflow: hidden;
  font-size: 14px;
  line-height: 32px;
  color: var(--color-font3);
  text-align: center;
  border: 1px solid var(--color-font3);
  border-radius: 16px;

  &-item {
    flex: 1;
  }

  &-item--active {
    color: var(--color-white);
    background-color: var(--color-main);
  }
}

.note-item {
  padding: 6px 0;
}

.action {
  margin-left: 12px;
}
</style>
