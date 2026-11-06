<script setup lang="ts">
import { onHide, onShow } from '@dcloudio/uni-app'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { recordAudio, stopRecording, synthesizeSpeech, transcribeAudio } from '@/api/aigc-audio'
import { get, post, request } from '@/utils/request'

const capabilities = ref({ chatEnabled: false, audioEnabled: false })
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
const messages = ref<{ role: string, content: string }[]>([])
const history = ref<{ id: string, title: string }[]>([])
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
  const session = await post<{ id: string }>('/api/aigc/session')
  sessionId.value = session.id
  courses.value = []
  messages.value = []
  await refresh()
}
async function select(id: string) {
  if (busy.value)
    return
  sessionId.value = id
  courses.value = []
  messages.value = await get(`/api/aigc/session/${id}`)
}
async function send() {
  if (
    busy.value
    || audioBusy.value
    || recording.value
    || !capabilities.value.chatEnabled
    || !question.value.trim()
  ) {
    return
  }
  error.value = ''
  try {
    if (!sessionId.value)
      await create()
    busy.value = true
    const text = question.value.trim()
    question.value = ''
    messages.value.push({ role: 'user', content: text })
    const answer = await post<{ content: string, tools: { name: string, data: unknown }[] }>(
      '/api/aigc/answer',
      { sessionId: sessionId.value, question: text },
      { timeout: 180000 },
    )
    messages.value.push({ role: 'assistant', content: answer.content })
    courses.value = answer.tools.flatMap(tool =>
      tool.name === 'searchCourses'
        ? (tool.data as { id: string, name: string }[])
        : tool.name === 'courseInfo'
          ? [tool.data as { id: string, name: string }]
          : [],
    )
    await refresh()
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : '请求失败'
  }
  finally {
    busy.value = false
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
  await post('/api/aigc/stop', { sessionId: sessionId.value })
}
async function remove(id: string) {
  if (busy.value)
    return
  await request(`/api/aigc/session/${id}`, { method: 'DELETE' })
  if (sessionId.value === id)
    await create()
  await refresh()
}
onMounted(async () => {
  try {
    capabilities.value = await get('/api/aigc/capabilities')
    await refresh()
    if (history.value[0])
      await select(history.value[0].id)
    else await create()
  }
  catch (e) {
    error.value = e instanceof Error ? e.message : '请先登录'
  }
})
</script>

<template>
  <view class="assistant">
    <view class="title">
      天机学习助手
    </view><view v-if="!capabilities.chatEnabled" class="hint">
      学习助手暂未启用，会话记录仍可查看。
    </view><button :disabled="busy" @click="create">
      新会话
    </button><scroll-view scroll-x class="history">
      <view v-for="session in history" :key="session.id" class="session">
        <text @click="select(session.id)">{{ session.title }}</text><text @click="rename(session.id)"> 改名 </text><text @click="remove(session.id)"> × </text>
      </view>
    </scroll-view><scroll-view scroll-y class="messages">
      <view v-if="!messages.length">
        试试问：如何开始学习 Java？
      </view><view v-for="(message, index) in messages" :key="index" class="message">
        <text>{{ message.role === 'user' ? '我' : '学习助手' }}</text><view>{{ message.content }}</view><button
          v-if="message.role === 'assistant' && capabilities.audioEnabled"
          :disabled="audioBusy"
          @click="speak(message.content)"
        >
          朗读
        </button>
      </view><view v-if="busy">
        正在思考，请稍候…
      </view>
    </scroll-view><button v-for="course in courses" :key="course.id" @click="openCourse(course.id)">
      {{ course.name }}
    </button><text v-if="error">{{ error }}</text><textarea
      v-model="question"
      :maxlength="4000"
      :disabled="busy"
      placeholder="输入学习问题"
    /><button v-if="busy" @click="stop">
      停止生成
    </button><button
      v-else
      :disabled="!question.trim() || !capabilities.chatEnabled || audioBusy || recording"
      @click="send"
    >
      发送
    </button>
    <!-- #ifdef MP-WEIXIN -->
    <button :disabled="!capabilities.audioEnabled || busy || audioBusy" @click="toggleRecording">
      {{ recording ? '结束录音' : audioBusy ? '正在处理语音…' : '语音输入' }}
    </button>
    <!-- #endif -->
    <text v-if="!capabilities.audioEnabled" class="hint">语音功能暂未启用。</text><text class="hint">回答仅供学习参考。</text>
  </view>
</template>

<style scoped>
.assistant {
  padding: 100rpx 28rpx 32rpx;
  color: #26354a;
}
.title {
  font-size: 38rpx;
  font-weight: 600;
  margin-bottom: 24rpx;
}
.history {
  white-space: nowrap;
  margin: 24rpx 0;
}
.session {
  display: inline-block;
  padding: 12rpx;
  background: #edf4ff;
  border-radius: 12rpx;
  margin-right: 12rpx;
}
.messages {
  height: 50vh;
}
.message {
  margin: 20rpx 0;
  padding: 20rpx;
  background: #f1f5fa;
  border-radius: 16rpx;
  white-space: pre-wrap;
  line-height: 1.8;
}
.message > text {
  font-weight: 600;
}
textarea {
  border: 1px solid #cbd5e1;
  border-radius: 12rpx;
  padding: 20rpx;
  width: auto;
  margin: 20rpx 0;
}
.hint {
  font-size: 24rpx;
  color: #64748b;
}
</style>
