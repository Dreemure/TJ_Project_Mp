<script setup lang="ts">
import type { CommentPayload } from './components/types'
import type { Question, Reply } from '@/api/classDetails'

import type { Id } from '@/api/types'
import { onLoad, onShow } from '@dcloudio/uni-app'
/**
 * 问答详情（移植自 H5 `pages/ask/askDetails.vue`）。
 *
 * 契约：`/pages/askDetails/index?id=<问题id>&detailsId=<课程id>&name=<课程名>`。
 *
 * 保留的交互与文案：问题主体、我要回答（匿名）、全部回答列表、
 * 每条回答下的「评论 / 点赞」、回复框（`ReplayForm`）、「点击查看全部N条回复」弹层、
 * 「相关问题」卡片（用户端就是静态文案）。
 *
 * 与用户端的差异（都是平台适配）：
 *   1. PrimeVue 的 Skeleton / Dialog → uview-pro 的 `u-loading` / `u-popup`；
 *   2. 回答列表改成 z-paging（`pageNo` / `pageSize` + `PageDTO`），回复列表仍是手动翻页
 *      （用户端就是「点击查看更多」的追加式分页，语义保持一致）；
 *   3. 用户端在 `onBeforeUnmount` 之类的地方没有做刷新，这里补 `onShow` 重新拉取
 *      （从提问页编辑完返回后要能看到最新内容）；
 *   4. 头像没有 `:onerror` 兜底（小程序里没有这个写法），取不到图就不显示 image。
 */
import { computed, ref } from 'vue'
import {
  getQuestionsDetails,
  getReply,
  LIKE_BIZ_TYPE,
  postAnswers,
  putLiked,
} from '@/api/classDetails'
import { sameId } from '@/api/types'

import { useUserStore } from '@/stores/user'
import RelatedQuestions from './components/RelatedQuestions.vue'
import ReplayForm from './components/ReplayForm.vue'

definePage({
  style: {
    navigationBarTitleText: '问答详情',
  },
})

const userStore = useUserStore()

/** 问题 id / 课程 id / 课程名：路由参数一律是字符串，且 id 可能是雪花号，不要数值化 */
const questionId = ref('')
const courseId = ref('')
const courseName = ref('')

/** 问题详情（接口层已按后端 QuestionVO 声明） */
const askInfo = ref<Question | null>(null)
const loading = ref(false)
const loadFailed = ref(false)
/** 是否已经加载过一次（onShow 里避免和 onLoad 重复请求） */
const loaded = ref(false)

// ===== 回答列表（z-paging） =====
const answersRef = ref<ZPagingRef<Reply>>()
const answers = ref<Reply[]>([])
const answerTotal = ref(0)
const answersFailed = ref(false)

const answersEmptyText = computed(() =>
  answersFailed.value ? '加载失败，请检查后端服务' : '还没有人回答，快来抢首答～',
)

// ===== 我要回答 =====
const description = ref('')
const anonymity = ref(false)
/** 内容非空才能点「回答」（用户端的 isSend 规则） */
const isSend = computed(() => description.value.trim() !== '')

// ===== 回复 / 评论 =====
/** 当前展开回复框的回答 / 评论 id */
const openReplyFormId = ref<Id>()
/** 一级回答（评论挂在它下面） */
const answerInfo = ref<Reply | null>(null)
/** 被回复对象（一级回答或某条评论） */
const targetInfo = ref<Reply | null>(null)
/** 回复列表（追加式分页，与用户端一致） */
const replyData = ref<Reply[]>([])
const replyTotal = ref(0)
const replyPageNo = ref(1)
const REPLY_PAGE_SIZE = 5
/** 当前展开回复列表的一级回答 id */
const isReplay = ref<Id>()
const replyLoading = ref(false)
/** 全部回复弹层 */
const showReplyPopup = ref(false)

/** 路由参数取值：query 里的值一定是字符串，缺失时给空串 */
function readQuery(query: Record<string, unknown> | undefined, key: string): string {
  const raw = query?.[key]
  return typeof raw === 'string' ? raw : ''
}

/** 问题详情：失败时页面走「问题不存在」空状态，不白屏 */
async function loadDetail(): Promise<void> {
  if (questionId.value === '') {
    loadFailed.value = true
    return
  }
  loading.value = true
  loadFailed.value = false
  try {
    const res = await getQuestionsDetails(questionId.value)
    askInfo.value = res?.data ?? null
    loaded.value = true
  }
  catch {
    // 拦截器已统一 toast
    askInfo.value = null
    loadFailed.value = true
  }
  finally {
    loading.value = false
  }
}

/** 拉一页回答（z-paging 的 @query） */
async function queryAnswers(pageNo: number, pageSize: number): Promise<void> {
  if (questionId.value === '') {
    answersRef.value?.completeByTotal([], 0)
    return
  }
  answersFailed.value = false
  try {
    const res = await getReply({ questionId: questionId.value, pageNo, pageSize })
    const page = res?.data
    answerTotal.value = page?.total ?? 0
    answersRef.value?.completeByTotal(page?.list ?? [], page?.total ?? 0)
  }
  catch {
    // 拦截器已统一 toast，这里保证不白屏
    answersFailed.value = true
    answerTotal.value = 0
    answersRef.value?.completeByTotal([], 0)
  }
}

/**
 * 拉回复（评论）列表：answerId 传了就查某条回答下的评论。
 * append 为 true 时接在已有列表后面（「点击查看更多」）。
 */
async function loadReplies(answerId: Id, append: boolean): Promise<void> {
  replyLoading.value = true
  try {
    const res = await getReply({
      answerId,
      pageNo: replyPageNo.value,
      pageSize: REPLY_PAGE_SIZE,
    })
    const page = res?.data
    const rows = page?.list ?? []
    replyData.value = append ? replyData.value.concat(rows) : rows
    replyTotal.value = page?.total ?? 0
    // 只有成功拿到数据才把回复列表展开到这条回答下面（与用户端一致）
    isReplay.value = answerId
  }
  catch {
    // 拦截器已统一 toast；整页加载失败时清空，追加失败时保留已有列表
    if (!append) {
      replyData.value = []
      replyTotal.value = 0
    }
  }
  finally {
    replyLoading.value = false
  }
}

/**
 * 打开回复框（父页面的 replayHandle）。
 * @param item 被回复对象
 * @param isAnswer 是否是一级回答（是的话它同时是「评论挂在谁下面」的回答）
 */
function replayHandle(item: Reply, isAnswer = false): void {
  openReplyFormId.value = item.id
  targetInfo.value = item
  if (isAnswer)
    answerInfo.value = item
}

/** 点「评论」：展开某条回答下的回复列表与回复框 */
function openReply(item: Reply): void {
  if (sameId(item.id, isReplay.value) && sameId(openReplyFormId.value, item.id))
    return
  replyPageNo.value = 1
  void loadReplies(item.id, false)
  replayHandle(item, true)
}

/** 行内「点击查看更多」：翻页后追加（用户端就是这样做的） */
function loadMoreReplies(): void {
  if (!isReplay.value)
    return
  replyPageNo.value += 1
  void loadReplies(isReplay.value, true)
}

/** 打开「全部回复」弹层（列表数据与行内是同一份） */
function openReplyPopup(): void {
  showReplyPopup.value = true
}

/** 弹层里继续加载回复 */
function loadMoreInPopup(): void {
  loadMoreReplies()
}

/** 提交一级回答：成功后刷新列表（与用户端一致） */
async function submitAnswer(): Promise<void> {
  if (!isSend.value || !askInfo.value)
    return
  try {
    const res = await postAnswers({
      questionId: askInfo.value.id,
      content: description.value,
      anonymity: anonymity.value,
    })
    if (res?.code === 200) {
      uni.showToast({ title: '回答成功！', icon: 'none' })
      description.value = ''
      anonymity.value = false
      // 重新从第一页拉，顺带刷新「全部回答(N)」的计数
      answersRef.value?.reload()
    }
  }
  catch {
    // 拦截器已统一 toast
  }
}

/** 子组件 ReplayForm 的回调：提交评论 / 回复 */
async function commentHandle(payload: CommentPayload): Promise<void> {
  if (!askInfo.value)
    return
  try {
    // targetUserId 取被回复人；被回复人就是一级回答时，退回提问者（与用户端一致）
    const targetUserId = targetInfo.value?.userId ?? askInfo.value.userId
    const res = await postAnswers({
      questionId: askInfo.value.id,
      content: payload.content,
      anonymity: payload.anonymity,
      answerId: answerInfo.value?.id,
      targetReplyId: targetInfo.value?.id,
      targetUserId,
    })
    if (res?.code === 200) {
      uni.showToast({ title: '回复成功！', icon: 'none' })
      openReplyFormId.value = undefined
      answerInfo.value = null
      targetInfo.value = null
      if (isReplay.value) {
        replyPageNo.value = 1
        void loadReplies(isReplay.value, false)
        // 回答上的「评论(N)」计数由后端给，重新拉一次回答列表
        answersRef.value?.reload()
      }
    }
  }
  catch {
    // 拦截器已统一 toast
  }
}

/**
 * 点赞回答 / 评论（同一个接口，用 liked 区分；`bizType` 问答固定 QA）。
 *
 * 点赞数按用户端的做法做**乐观更新**：`likedTimes` 是 tj-remark 实时查点赞集合基数得到的，
 * 点一下赞真实值就是 ±1，所以本地同步加减与后端一致；下次拉列表会以后端值为准。
 */
async function likedHandle(item: Reply): Promise<void> {
  const liked = !item.liked
  try {
    const res = await putLiked({ bizId: item.id, liked, bizType: LIKE_BIZ_TYPE.QA })
    if (res?.code === 200) {
      item.liked = liked
      const times = item.likedTimes ?? 0
      item.likedTimes = liked ? times + 1 : Math.max(0, times - 1)
    }
  }
  catch {
    // 拦截器已统一 toast
  }
}

onLoad((query) => {
  questionId.value = readQuery(query, 'id')
  courseId.value = readQuery(query, 'detailsId')
  courseName.value = readQuery(query, 'name')
  void loadDetail()
})

// 从提问页（编辑问题）返回后刷新，保证看到的是最新内容
onShow(() => {
  if (!loaded.value)
    return
  void loadDetail()
  answersRef.value?.reload()
})
</script>

<template>
  <view class="page-wrap">
    <view v-if="loading" class="page-card fx-ct py-40px">
      <u-loading mode="circle" color="var(--color-main)" />
    </view>

    <template v-else-if="askInfo">
      <!-- 问题主体 -->
      <view class="page-card">
        <view class="fx-al-ct ft-12 ft-cl-des">
          <image
            v-if="askInfo.userIcon"
            class="mr-8px h-24px w-24px rounded-full"
            :src="askInfo.userIcon"
            mode="aspectFill"
          />
          <text>{{ askInfo.userName || '匿名' }}</text>
        </view>

        <view class="mt-6px ft-18 ft-wt-600">
          {{ askInfo.title }}
        </view>
        <view class="mt-4px ft-12 ft-cl-des">
          {{ askInfo.createTime }}
        </view>
        <view class="question-desc mt-6px ft-14">
          {{ askInfo.description }}
        </view>
      </view>

      <!-- 我要回答 -->
      <view class="page-card">
        <view class="mb-10px ft-16 ft-wt-600">
          我要回答
        </view>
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
              height="240"
              count
              border="surround"
              placeholder="请发表高见"
            />
            <view class="fx-sb fx-al-ct mt-10px">
              <u-checkbox v-model="anonymity">
                <text class="ft-14">匿名回答</text>
              </u-checkbox>
              <u-button type="primary" :disabled="!isSend" @click="submitAnswer">
                回答
              </u-button>
            </view>
          </view>
        </view>
      </view>

      <!-- 全部回答 -->
      <view class="page-card">
        <view class="pb-10px divider-b ft-16 ft-wt-600">
          全部回答({{ answerTotal }})
        </view>

        <view class="list-area">
          <z-paging
            ref="answersRef"
            v-model="answers"
            :fixed="false"
            :auto-full-height="false"
            :default-page-size="10"
            :empty-view-text="answersEmptyText"
            @query="queryAnswers"
          >
            <view v-for="item in answers" :key="item.id" class="answer-item">
              <view class="fx-al-ct ft-12 ft-cl-des">
                <image
                  v-if="item.userIcon"
                  class="mr-8px h-24px w-24px rounded-full"
                  :src="item.userIcon"
                  mode="aspectFill"
                />
                <text>{{ item.userName || '匿名' }}</text>
              </view>

              <view class="mt-6px ft-14 leading-22px answer-content">
                {{ item.content }}
              </view>

              <view class="fx-sb fx-al-ct mt-8px">
                <text class="ft-12 ft-cl-des">{{ item.createTime }}</text>
                <view class="fx-al-ct ft-12 ft-cl-2">
                  <text class="action" @click="openReply(item)">评论({{ item.replyTimes ?? 0 }})</text>
                  <text
                    class="action"
                    :class="item.liked ? 'text-main' : ''"
                    @click="likedHandle(item)"
                  >
                    点赞({{ item.likedTimes ?? 0 }})
                  </text>
                </view>
              </view>

              <!-- 回复框（与用户端一样插在这条回答下面） -->
              <ReplayForm
                v-if="sameId(openReplyFormId, item.id)"
                :key="`form-${item.id}`"
                :name="item.userName || '匿名'"
                @comment-handle="commentHandle"
              />

              <!-- 回复列表 -->
              <view v-show="sameId(isReplay, item.id)" class="reply-list">
                <view v-for="it in replyData" :key="it.id" class="reply-item">
                  <view class="fx-al-ct ft-12 ft-cl-des">
                    <image
                      v-if="it.userIcon"
                      class="mr-8px h-20px w-20px rounded-full"
                      :src="it.userIcon"
                      mode="aspectFill"
                    />
                    <text>
                      {{ it.userName || '匿名' }} 回复 {{ it.targetUserName || '匿名用户' }}
                    </text>
                  </view>

                  <view class="mt-4px ft-14 leading-22px answer-content">
                    {{ it.content }}
                  </view>

                  <view class="fx-sb fx-al-ct mt-6px">
                    <text class="ft-12 ft-cl-des">{{ it.createTime }}</text>
                    <view class="fx-al-ct ft-12 ft-cl-2">
                      <text class="action" @click="replayHandle(it)">回复</text>
                      <text
                        class="action"
                        :class="it.liked ? 'text-main' : ''"
                        @click="likedHandle(it)"
                      >
                        点赞({{ it.likedTimes ?? 0 }})
                      </text>
                    </view>
                  </view>

                  <ReplayForm
                    v-if="sameId(openReplyFormId, it.id)"
                    :key="`reply-form-${it.id}`"
                    :name="it.userName || '匿名'"
                    @comment-handle="commentHandle"
                  />
                </view>

                <view
                  v-if="replyTotal > REPLY_PAGE_SIZE"
                  class="fx-ct py-6px ft-12 text-main"
                  @click="openReplyPopup"
                >
                  点击查看全部{{ replyTotal }}条回复
                </view>
              </view>
            </view>
          </z-paging>
        </view>
      </view>

      <!-- 相关问题 -->
      <RelatedQuestions :id="courseId" :title="courseName" />
    </template>

    <u-empty
      v-else
      mode="list"
      :text="loadFailed ? '问题加载失败，请检查后端服务' : '问题不存在或已被删除～'"
      margin-top="60"
    />

    <!-- 全部回复弹层（与用户端一样用同一个列表数据） -->
    <u-popup
      v-model="showReplyPopup"
      mode="bottom"
      height="70%"
      :safe-area-inset-bottom="true"
      @close="showReplyPopup = false"
    >
      <view class="popup-wrap">
        <view class="fx-sb fx-al-ct pb-10px divider-b">
          <text class="ft-16 ft-wt-600">全部回复({{ replyTotal }})</text>
          <text class="ft-14 ft-cl-des" @click="showReplyPopup = false">关闭</text>
        </view>

        <scroll-view class="popup-body" scroll-y>
          <view v-for="it in replyData" :key="`dialog-${it.id}`" class="reply-item">
            <view class="fx-al-ct ft-12 ft-cl-des">
              <image
                v-if="it.userIcon"
                class="mr-8px h-20px w-20px rounded-full"
                :src="it.userIcon"
                mode="aspectFill"
              />
              <text>{{ it.userName || '匿名' }} 回复 {{ it.targetUserName || '匿名用户' }}</text>
            </view>

            <view class="mt-4px ft-14 leading-22px answer-content">
              {{ it.content }}
            </view>

            <view class="fx-sb fx-al-ct mt-6px">
              <text class="ft-12 ft-cl-des">{{ it.createTime }}</text>
              <view class="fx-al-ct ft-12 ft-cl-2">
                <text class="action" @click="replayHandle(it)">回复</text>
                <text class="action" :class="it.liked ? 'text-main' : ''" @click="likedHandle(it)">
                  点赞({{ it.likedTimes ?? 0 }})
                </text>
              </view>
            </view>

            <ReplayForm
              v-if="sameId(openReplyFormId, it.id)"
              :key="`dialog-form-${it.id}`"
              :name="it.userName || '匿名'"
              @comment-handle="commentHandle"
            />
          </view>

          <view v-if="replyLoading" class="fx-ct py-10px ft-12 ft-cl-des">
            加载中...
          </view>
          <view
            v-else-if="replyData.length < replyTotal"
            class="fx-ct py-10px ft-12 text-main"
            @click="loadMoreInPopup"
          >
            点击查看更多
          </view>
          <view v-else class="fx-ct py-10px ft-12 ft-cl-des">
            没有更多了
          </view>
        </scroll-view>
      </view>
    </u-popup>
  </view>
</template>

<style lang="scss" scoped>
/* 回答列表固定高度：z-paging 用 fixed=false 时需要父容器给出高度 */
.list-area {
  height: 50vh;
}

.question-desc,
.answer-content {
  /* 后端正文里带换行，保留用户端的 whitespace-pre-line 效果 */
  white-space: pre-line;
  word-break: break-all;
}

.answer-item {
  padding: 10px 0;
  border-bottom: 1px solid var(--color-background2);
}

.reply-list {
  padding: 8px 0 0 10px;
  margin-top: 8px;
  background-color: var(--color-background5);
  border-radius: 8px;
}

.reply-item {
  padding: 6px 10px 10px;
}

.action {
  margin-left: 12px;
}

.popup-wrap {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 12px;
}

.popup-body {
  /* scroll-view 必须有确定高度（flex:1 在部分小程序里不生效） */
  height: 56vh;
  min-height: 0;
}
</style>
