<script setup lang="ts">
import type { AiMessage, AiReference, AiVote } from '@/api/aigc'
import { onHide, onShow } from '@dcloudio/uni-app'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { AnswerCancellation, streamAnswer } from '@/api/aigc'
import { recordAudio, stopRecording, synthesizeSpeech, transcribeAudio } from '@/api/aigc-audio'
import SignInRequired from '@/components/SignInRequired.vue'
import TjEmpty from '@/components/TjEmpty.vue'
import TjIcon from '@/components/TjIcon.vue'
import { isLocalH5Preview } from '@/preview/mode'
import { useUserStore } from '@/stores/user'
import { get, post, request } from '@/utils/request'

const capabilities = ref({ chatEnabled: false, audioEnabled: false })
const userStore = useUserStore()
const recording = ref(false)
const audioBusy = ref(false)
let active = true
let player: ReturnType<typeof uni.createInnerAudioContext> | undefined
let audioPath = ''
const courses = ref<{ id: string, name: string }[]>([])
const sessionId = ref('')
const question = ref('')
const busy = ref(false)
const error = ref('')
const messages = ref<AiMessage[]>([])
let generation: AnswerCancellation | undefined
interface SessionSummary {
  id: string
  title: string
}

const history = ref<SessionSummary[]>([])
const canSend = computed(() =>
  capabilities.value.chatEnabled
  && !busy.value
  && !audioBusy.value
  && !recording.value
  && question.value.trim().length > 0,
)
const canRecord = computed(() =>
  capabilities.value.audioEnabled && !busy.value && !audioBusy.value,
)
const currentSession = computed(() => history.value.find(item => item.id === sessionId.value) ?? null)
// #ifdef H5
let browserAudio: HTMLAudioElement | undefined
let browserUrl = ''
// #endif
function fail(errorValue: unknown) {
  error.value = errorValue instanceof Error ? errorValue.message : '操作失败'
}
async function toggleRecording() {
  if (recording.value) {
    stopRecording()
    return
  }
  if (!capabilities.value.audioEnabled || busy.value || audioBusy.value)
    return
  recording.value = true
  try {
    const file = await recordAudio()
    recording.value = false
    if (!active)
      return
    audioBusy.value = true
    question.value = await transcribeAudio(file)
  }
  catch (e) {
    if (active)
      fail(e)
  }
  finally {
    recording.value = false
    audioBusy.value = false
  }
}
function cleanPlayer() {
  player?.destroy()
  player = undefined
  // #ifdef H5
  browserAudio?.pause()
  browserAudio = undefined
  if (browserUrl)
    URL.revokeObjectURL(browserUrl)
  browserUrl = ''
  // #endif
  // #ifdef MP-WEIXIN
  if (audioPath) {
    uni.getFileSystemManager().unlink({ filePath: audioPath, fail: () => {} })
    audioPath = ''
  }
  // #endif
}
async function speak(text: string) {
  if (!capabilities.value.audioEnabled || audioBusy.value)
    return
  audioBusy.value = true
  try {
    const bytes = await synthesizeSpeech(text)
    if (!active)
      return
    cleanPlayer()
    // #ifdef MP-WEIXIN
    audioPath = `${wx.env.USER_DATA_PATH}/tj-assistant-${Date.now()}.mp3`
    await new Promise<void>((resolve, reject) =>
      uni
        .getFileSystemManager()
        .writeFile({ filePath: audioPath, data: bytes, success: () => resolve(), fail: reject }),
    )
    if (!active) {
      cleanPlayer()
      return
    }
    player = uni.createInnerAudioContext()
    player.src = audioPath
    player.onError(() => {
      error.value = '音频播放失败'
      cleanPlayer()
    })
    player.play()
    // #endif
    // #ifdef H5
    browserUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
    browserAudio = new Audio(browserUrl)
    await browserAudio.play()
    // #endif
  }
  catch (e) {
    fail(e)
  }
  finally {
    audioBusy.value = false
  }
}
onShow(() => {
  active = true
})
onHide(() => {
  active = false
  if (recording.value)
    stopRecording()
  cleanPlayer()
})
onBeforeUnmount(() => {
  generation?.abort()
  active = false
  if (recording.value)
    stopRecording()
  cleanPlayer()
})
async function refresh() {
  history.value = await get('/api/aigc/history')
}
async function create() {
  if (busy.value || audioBusy.value || recording.value)
    return
  try {
    await createSession()
  }
  catch (e) {
    fail(e)
  }
}
async function createSession() {
  const session = await post<{ id: string }>('/api/aigc/session')
  sessionId.value = session.id
  courses.value = []
  messages.value = []
  await refresh()
}
async function select(id: string) {
  if (busy.value)
    return
  try {
    const next = await get<AiMessage[]>(`/api/aigc/session/${id}`)
    if (busy.value)
      return
    sessionId.value = id
    courses.value = []
    messages.value = next
  }
  catch (e) {
    fail(e)
  }
}
async function send(regenerateMessageId?: string) {
  const previous = regenerateMessageId ? messages.value.slice(-2) : []
  const text = previous[0]?.content ?? question.value.trim()
  if (
    busy.value
    || audioBusy.value
    || recording.value
    || !capabilities.value.chatEnabled
    || !text
  ) {
    return
  }
  error.value = ''
  busy.value = true
  const controller = new AnswerCancellation()
  generation = controller
  let answer: AiMessage | undefined
  try {
    if (!sessionId.value)
      await createSession()
    if (controller.aborted)
      return
    if (regenerateMessageId)
      messages.value.splice(-2)
    else
      question.value = ''
    courses.value = []
    messages.value.push({ role: 'user', content: text }, { role: 'assistant', content: '' })
    answer = messages.value[messages.value.length - 1]!
    const reply = answer
    await streamAnswer({ sessionId: sessionId.value, question: text, regenerateMessageId }, controller, (event) => {
      controller.receivedEvent = true
      if (event.eventType === 'data')
        reply.content += String(event.eventData)
      if (event.eventType === 'message')
        reply.id = String(event.eventData)
      if (event.eventType === 'references')
        reply.references = event.eventData as AiReference[]
      if (event.eventType === 'param') {
        const tool = event.eventData as { name: string, data: unknown }
        if (tool.name === 'searchCourses')
          courses.value = tool.data as typeof courses.value
        if (tool.name === 'courseInfo')
          courses.value = [tool.data as typeof courses.value[number]]
      }
    })
    await refresh()
  }
  catch (e) {
    if (!controller.aborted) {
      fail(e)
      if (!regenerateMessageId && !answer?.id)
        question.value = text
    }
  }
  finally {
    if (answer && regenerateMessageId && !answer.id) {
      messages.value.splice(-2, 2, ...previous)
    }
    else if (answer && !answer.content) {
      messages.value.splice(-2)
      question.value = text
    }
    generation = undefined
    busy.value = false
  }
}
async function feedback(message: AiMessage, vote: AiVote) {
  try {
    const choice = message.feedback === vote ? 'clear' : vote
    await request(`/api/aigc/session/${sessionId.value}/feedback`, {
      method: 'PUT',
      data: { messageId: message.id, vote: choice },
    })
    message.feedback = choice === 'clear' ? undefined : choice
  }
  catch (e) {
    fail(e)
  }
}
async function rename(id: string) {
  if (busy.value)
    return
  uni.showModal({
    title: '修改标题',
    editable: true,
    success: async (result) => {
      if (!result.confirm || !result.content?.trim())
        return
      try {
        await request(`/api/aigc/session/${id}`, { method: 'PUT', data: { title: result.content } })
        await refresh()
      }
      catch (e) {
        error.value = e instanceof Error ? e.message : '改名失败'
      }
    },
  })
}
function openCourse(id: string) {
  uni.navigateTo({ url: `/pages/course/detail?id=${encodeURIComponent(id)}` })
}
async function stop() {
  // 排队时 Java 尚未收到问题，关闭当前请求即可退出队列。
  if (!generation?.receivedEvent)
    generation?.abort()
  try {
    if (sessionId.value)
      await post('/api/aigc/stop', { sessionId: sessionId.value })
  }
  catch (e) {
    fail(e)
    generation?.abort()
  }
}
async function remove(id: string) {
  if (busy.value)
    return
  try {
    await request(`/api/aigc/session/${id}`, { method: 'DELETE' })
    if (sessionId.value === id) {
      sessionId.value = ''
      courses.value = []
      messages.value = []
    }
    await refresh()
  }
  catch (e) {
    fail(e)
  }
}
watch(() => userStore.canViewAccount, async (canViewAccount) => {
  if (!canViewAccount)
    return
  try {
    capabilities.value = await get('/api/aigc/capabilities')
    await refresh()
    if (history.value[0])
      await select(history.value[0].id)
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : '请先登录'
  }
}, { immediate: true })
</script>

<template>
  <view class="assistant-page">
    <NavBar title="学习助手" />
    <view class="mp-content assistant-body">
      <SignInRequired
        v-if="!userStore.canViewAccount"
        message="登录后可以向学习助手提问和查看历史会话。"
      />
      <template v-else>
        <view v-if="isLocalH5Preview" class="notice">
          <TjIcon name="info" :size="14" color="#b94735" />
          <text>本地演示 · 回复为示例</text>
        </view>
        <view v-if="!capabilities.chatEnabled" class="notice">
          <TjIcon name="info" :size="14" color="#b94735" />
          <text>学习助手暂未启用，会话记录仍可查看</text>
        </view>

        <scroll-view scroll-x class="session-bar">
          <view class="session-track">
            <button
              v-for="session in history"
              :key="session.id"
              class="session-chip"
              :class="{ 'session-chip--active': session.id === sessionId }"
              @click="select(session.id)"
            >
              <TjIcon name="chatbubble" :size="12" :color="session.id === sessionId ? '#b94735' : '#8a94a6'" />
              <text class="session-title">{{ session.title }}</text>
            </button>
            <button class="session-add" :disabled="busy" @click="create">
              <TjIcon name="plus" :size="12" color="#b94735" />
              新会话
            </button>
          </view>
        </scroll-view>

        <view v-if="currentSession" class="session-tools">
          <text class="session-current">当前：{{ currentSession.title }}</text>
          <view class="session-tools-actions">
            <button class="mini-action" @click="rename(currentSession.id)">
              <TjIcon name="compose" :size="12" color="#5b6676" />
              改名
            </button>
            <button class="mini-action mini-action--danger" @click="remove(currentSession.id)">
              <TjIcon name="trash" :size="12" color="#b94735" />
              删除
            </button>
          </view>
        </view>

        <scroll-view scroll-y class="message-list">
          <view v-if="!messages.length" class="empty-state">
            <TjEmpty icon="chatbubble" text="向学习助手提问" />
            <text class="empty-hint">可以问课程、学习方法，或让助手推荐一门课</text>
            <view class="suggestions">
              <button
                v-for="item in ['如何开始学习 Java？', '推荐一门入门课程', '帮我制定学习计划']"
                :key="item"
                class="suggestion"
                @click="question = item"
              >
                {{ item }}
              </button>
            </view>
          </view>

          <view
            v-for="(message, index) in messages"
            :key="index"
            class="msg"
            :class="message.role === 'user' ? 'msg--user' : 'msg--assistant'"
          >
            <view v-if="message.role !== 'user'" class="msg-avatar">
              <TjIcon name="chatbubble-filled" :size="16" color="#b94735" />
            </view>
            <view class="msg-bubble">
              <text class="msg-text">{{ message.content }}</text>

              <view v-if="message.references?.length" class="msg-refs">
                <view v-for="(source, sourceIndex) in message.references" :key="sourceIndex" class="msg-ref">
                  <text class="msg-ref-index">{{ sourceIndex + 1 }}</text>
                  <text class="msg-ref-title">{{ source.title }}</text>
                  <text v-if="source.source" class="msg-ref-source">{{ source.source }}</text>
                </view>
              </view>

              <view
                v-if="message.role === 'assistant' && (message.id || capabilities.audioEnabled)"
                class="msg-actions"
              >
                <button
                  v-if="capabilities.audioEnabled"
                  class="msg-action"
                  :disabled="audioBusy"
                  @click="speak(message.content)"
                >
                  <TjIcon name="sound" :size="14" color="#8a94a6" />
                  朗读
                </button>
                <template v-if="message.id && !busy">
                  <button
                    class="msg-action"
                    :class="{ 'msg-action--on': message.feedback === 'up' }"
                    @click="feedback(message, 'up')"
                  >
                    <TjIcon name="hand-up" :size="14" :color="message.feedback === 'up' ? '#b94735' : '#8a94a6'" />
                    有用
                  </button>
                  <button
                    class="msg-action"
                    :class="{ 'msg-action--on': message.feedback === 'down' }"
                    @click="feedback(message, 'down')"
                  >
                    <TjIcon name="close" :size="14" :color="message.feedback === 'down' ? '#b94735' : '#8a94a6'" />
                    无用
                  </button>
                  <button
                    class="msg-action"
                    :class="{ 'msg-action--on': message.feedback === 'report' }"
                    @click="feedback(message, 'report')"
                  >
                    <TjIcon name="info" :size="14" :color="message.feedback === 'report' ? '#b94735' : '#8a94a6'" />
                    举报
                  </button>
                  <button
                    v-if="index === messages.length - 1"
                    class="msg-action"
                    @click="send(message.id)"
                  >
                    <TjIcon name="refresh" :size="14" color="#8a94a6" />
                    重新生成
                  </button>
                </template>
              </view>
            </view>
          </view>

          <view v-if="busy && !messages[messages.length - 1]?.content" class="msg msg--assistant">
            <view class="msg-avatar">
              <TjIcon name="chatbubble-filled" :size="16" color="#b94735" />
            </view>
            <view class="msg-bubble msg-bubble--typing">
              <text class="typing-dot" />
              <text class="typing-dot" />
              <text class="typing-dot" />
            </view>
          </view>
        </scroll-view>

        <view v-if="courses.length" class="course-strip">
          <text class="course-strip-title">推荐课程</text>
          <view class="course-strip-list">
            <button
              v-for="course in courses"
              :key="course.id"
              class="course-chip"
              @click="openCourse(course.id)"
            >
              {{ course.name }}
            </button>
          </view>
        </view>

        <view v-if="error" class="error-box">
          {{ error }}
        </view>

        <view class="composer">
          <view class="composer-box">
            <textarea
              v-model="question"
              class="composer-input"
              :maxlength="4000"
              :disabled="busy"
              :auto-height="true"
              placeholder="输入学习问题，例如：如何开始学习 Java？"
            />
            <button v-if="busy" class="send-btn send-btn--stop" @click="stop">
              <TjIcon name="close" :size="18" color="#ffffff" />
            </button>
            <button
              v-else
              class="send-btn"
              :class="{ 'send-btn--disabled': !canSend }"
              :disabled="!canSend"
              @click="send()"
            >
              <TjIcon name="paperplane-filled" :size="18" :color="canSend ? '#ffffff' : '#b94735'" />
            </button>
          </view>
          <view class="composer-foot">
            <text class="hint">回答仅供学习参考</text>
            <!-- #ifdef MP-WEIXIN -->
            <button class="mic-btn" :disabled="!canRecord" @click="toggleRecording">
              <TjIcon name="mic" :size="14" color="#b94735" />
              {{ recording ? '结束录音' : audioBusy ? '处理中…' : '语音输入' }}
            </button>
            <!-- #endif -->
          </view>
        </view>
      </template>
    </view>
  </view>
</template>

<style lang="scss" scoped>
.assistant-page {
  min-height: 100vh;
  background: var(--color-bg);
}

.assistant-body {
  display: flex;
  flex-direction: column;
  gap: 18rpx;
  padding: 20rpx 28rpx 36rpx;
  height: calc(100vh - 88rpx);
  box-sizing: border-box;
}

.notice {
  display: flex;
  align-items: center;
  gap: 10rpx;
  padding: 14rpx 20rpx;
  border-radius: 16rpx;
  background: var(--color-main-soft);
  color: var(--color-main);
  font-size: 24rpx;
}

.session-bar {
  flex-shrink: 0;
  white-space: nowrap;
}

.session-track {
  display: inline-flex;
  align-items: center;
  gap: 12rpx;
  padding: 2rpx;
}

.session-chip,
.session-add {
  display: inline-flex;
  align-items: center;
  gap: 8rpx;
  height: 60rpx;
  padding: 0 22rpx;
  border-radius: 30rpx;
  background: var(--color-surface);
  color: var(--color-text-2);
  font-size: 24rpx;
  box-shadow: 0 6rpx 18rpx rgba(25, 35, 43, 0.04);
}

.session-chip--active {
  background: var(--color-main-soft);
  color: var(--color-main);
  font-weight: 600;
}

.session-title {
  max-width: 220rpx;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.session-add {
  color: var(--color-main);
  border: 1rpx dashed var(--color-main-soft);
}

.session-tools {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12rpx;
  color: var(--color-text-3);
  font-size: 22rpx;
}

.session-current {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.session-tools-actions {
  display: flex;
  gap: 8rpx;
}

.mini-action {
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  height: 44rpx;
  padding: 0 14rpx;
  border-radius: 22rpx;
  background: var(--color-surface);
  color: var(--color-text-2);
  font-size: 22rpx;
}

.mini-action--danger {
  color: var(--color-main);
}

.message-list {
  flex: 1;
  min-height: 0;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10rpx;
  padding: 60rpx 20rpx 30rpx;
}

.empty-hint {
  color: var(--color-text-3);
  font-size: 24rpx;
  text-align: center;
}

.suggestions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 14rpx;
  margin-top: 22rpx;
}

.suggestion {
  padding: 16rpx 24rpx;
  border-radius: 24rpx;
  background: var(--color-surface);
  color: var(--color-text-2);
  font-size: 24rpx;
  box-shadow: 0 6rpx 16rpx rgba(25, 35, 43, 0.05);
}

.msg {
  display: flex;
  align-items: flex-start;
  gap: 14rpx;
  margin-bottom: 24rpx;
}

.msg--user {
  flex-direction: row-reverse;
}

.msg-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56rpx;
  height: 56rpx;
  border-radius: 50%;
  background: var(--color-main-soft);
  flex-shrink: 0;
}

.msg-bubble {
  max-width: 82%;
  padding: 22rpx 24rpx;
  border-radius: 22rpx;
  background: var(--color-surface);
  box-shadow: 0 8rpx 22rpx rgba(25, 35, 43, 0.05);
}

.msg--assistant .msg-bubble {
  border-top-left-radius: 8rpx;
}

.msg--user .msg-bubble {
  border-top-right-radius: 8rpx;
  background: var(--color-main);
  color: #ffffff;
}

.msg-text {
  font-size: 27rpx;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}

.msg-refs {
  display: flex;
  flex-direction: column;
  gap: 8rpx;
  margin-top: 14rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid var(--color-border);
}

.msg-ref {
  display: flex;
  align-items: center;
  gap: 8rpx;
  font-size: 22rpx;
  color: var(--color-text-3);
}

.msg-ref-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 30rpx;
  height: 30rpx;
  padding: 0 6rpx;
  border-radius: 8rpx;
  background: var(--color-main-soft);
  color: var(--color-main);
  font-size: 20rpx;
}

.msg-ref-source {
  opacity: 0.7;
}

.msg-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 16rpx;
  margin-top: 14rpx;
  padding-top: 12rpx;
  border-top: 1rpx solid var(--color-border);
}

.msg-action {
  display: inline-flex;
  align-items: center;
  gap: 4rpx;
  color: var(--color-text-3);
  font-size: 22rpx;
}

.msg-action--on {
  color: var(--color-main);
}

.msg-bubble--typing {
  display: flex;
  align-items: center;
  gap: 8rpx;
  padding: 26rpx 28rpx;
}

.typing-dot {
  width: 10rpx;
  height: 10rpx;
  border-radius: 50%;
  background: var(--color-text-3);
  opacity: 0.5;
  animation: typing 1.2s infinite ease-in-out;
}

.typing-dot:nth-child(2) {
  animation-delay: 0.15s;
}

.typing-dot:nth-child(3) {
  animation-delay: 0.3s;
}

@keyframes typing {
  0%,
  80%,
  100% {
    opacity: 0.3;
    transform: translateY(0);
  }
  40% {
    opacity: 0.9;
    transform: translateY(-6rpx);
  }
}

.course-strip {
  flex-shrink: 0;
}

.course-strip-title {
  display: block;
  margin-bottom: 10rpx;
  color: var(--color-text-3);
  font-size: 22rpx;
}

.course-strip-list {
  display: flex;
  gap: 12rpx;
  overflow-x: auto;
}

.course-chip {
  flex-shrink: 0;
  padding: 14rpx 22rpx;
  border-radius: 18rpx;
  background: var(--color-surface);
  color: var(--color-text-2);
  font-size: 24rpx;
  box-shadow: 0 6rpx 16rpx rgba(25, 35, 43, 0.05);
}

.error-box {
  flex-shrink: 0;
  padding: 16rpx 22rpx;
  border-radius: 16rpx;
  background: #fdecec;
  color: #b3261e;
  font-size: 24rpx;
}

.composer {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 10rpx;
}

.composer-box {
  display: flex;
  align-items: flex-end;
  gap: 12rpx;
  padding: 16rpx 16rpx 16rpx 24rpx;
  border-radius: 28rpx;
  background: var(--color-surface);
  box-shadow: 0 10rpx 30rpx rgba(25, 35, 43, 0.08);
}

.composer-input {
  flex: 1;
  min-height: 60rpx;
  max-height: 220rpx;
  padding: 8rpx 0;
  font-size: 27rpx;
  line-height: 1.6;
  color: var(--color-text);
}

.send-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 68rpx;
  height: 68rpx;
  border-radius: 50%;
  background: var(--color-main);
  flex-shrink: 0;
}

.send-btn--stop {
  background: var(--color-text-3);
}

.send-btn--disabled {
  background: var(--color-main-soft);
  opacity: 1;
}

.composer-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 8rpx;
}

.hint {
  color: var(--color-text-3);
  font-size: 22rpx;
}

.mic-btn {
  display: inline-flex;
  align-items: center;
  gap: 6rpx;
  color: var(--color-main);
  font-size: 22rpx;
}
</style>
