<script setup lang="ts">
import type { AiMessage, AiReference, AiVote } from '@/api/aigc'
import { onHide, onShow } from '@dcloudio/uni-app'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { AnswerCancellation, streamAnswer } from '@/api/aigc'
import { recordAudio, stopRecording, synthesizeSpeech, transcribeAudio } from '@/api/aigc-audio'
import SignInRequired from '@/components/SignInRequired.vue'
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
  <view class="assistant px-28rpx pb-32rpx pt-100rpx">
    <view class="mb-24rpx text-38rpx font-600">
      天机学习助手
    </view>
    <SignInRequired
      v-if="!userStore.canViewAccount"
      message="登录后可以向学习助手提问和查看历史会话。"
    />
    <template v-else>
      <view v-if="isLocalH5Preview" class="hint text-24rpx">
        本地演示 · 回复为示例
      </view>
      <view v-if="!capabilities.chatEnabled" class="hint text-24rpx">
        学习助手暂未启用，会话记录仍可查看。
      </view>
      <button :disabled="busy" @click="create">
        新会话
      </button>
      <scroll-view scroll-x class="my-24rpx whitespace-nowrap">
        <view
          v-for="session in history"
          :key="session.id"
          class="session mr-12rpx inline-block rounded-12rpx p-12rpx"
        >
          <text @click="select(session.id)">{{ session.title }}</text>
          <text @click="rename(session.id)"> 改名 </text>
          <text @click="remove(session.id)"> × </text>
        </view>
      </scroll-view>
      <scroll-view scroll-y class="messages h-50vh">
        <view v-if="!messages.length">
          试试问：如何开始学习 Java？
        </view>
        <view
          v-for="(message, index) in messages"
          :key="index"
          class="message my-20rpx whitespace-pre-wrap rounded-16rpx p-20rpx"
        >
          <text class="font-600">{{ message.role === 'user' ? '我' : '学习助手' }}</text>
          <view>{{ message.content }}</view>
          <button
            v-if="message.role === 'assistant' && capabilities.audioEnabled"
            :disabled="audioBusy"
            @click="speak(message.content)"
          >
            朗读
          </button>
          <view
            v-for="(source, sourceIndex) in message.references"
            :key="sourceIndex"
            class="hint text-24rpx"
          >
            [{{ sourceIndex + 1 }}] {{ source.title }}{{ source.source ? ` · ${source.source}` : '' }}
          </view>
          <view v-if="message.id && !busy" class="feedback">
            <button size="mini" @click="feedback(message, 'up')">
              {{ message.feedback === 'up' ? '已赞' : '有用' }}
            </button>
            <button size="mini" @click="feedback(message, 'down')">
              {{ message.feedback === 'down' ? '已标记' : '无用' }}
            </button>
            <button size="mini" @click="feedback(message, 'report')">
              {{ message.feedback === 'report' ? '已举报' : '举报' }}
            </button>
            <button v-if="index === messages.length - 1" size="mini" @click="send(message.id)">
              重新生成
            </button>
          </view>
        </view>
        <view v-if="busy && !messages[messages.length - 1]?.content">
          正在思考，请稍候…
        </view>
      </scroll-view>
      <button v-for="course in courses" :key="course.id" @click="openCourse(course.id)">
        {{ course.name }}
      </button>
      <text v-if="error">{{ error }}</text>
      <textarea
        v-model="question"
        class="assistant-input my-20rpx w-auto rounded-12rpx p-20rpx"
        :maxlength="4000"
        :disabled="busy"
        placeholder="输入学习问题"
      />
      <button v-if="busy" @click="stop">
        停止生成
      </button>
      <button v-else :disabled="!canSend" @click="send()">
        发送
      </button>
      <!-- #ifdef MP-WEIXIN -->
      <button :disabled="!canRecord" @click="toggleRecording">
        {{ recording ? '结束录音' : audioBusy ? '正在处理语音…' : '语音输入' }}
      </button>
      <!-- #endif -->
      <text v-if="!capabilities.audioEnabled && !isLocalH5Preview" class="hint text-24rpx">
        语音功能暂未启用。
      </text>
      <text class="hint text-24rpx">回答仅供学习参考。</text>
    </template>
  </view>
</template>

<style lang="scss" scoped>
.assistant {
  color: #26354a;
}

.session {
  background: #edf4ff;
}

.message {
  background: #f1f5fa;
  line-height: 1.8;
}

.assistant-input {
  border: 1px solid #cbd5e1;
}

.hint {
  color: #64748b;
}
</style>
