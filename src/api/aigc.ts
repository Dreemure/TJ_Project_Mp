import { getApiHost } from '@/config/env'
import { useUserStore } from '@/stores/user'
import { ensureFreshSession, post } from '@/utils/request'

export interface AiReference {
  title: string
  source: string
  version: number
  chunk: number
  text: string
}

export type AiVote = 'up' | 'down' | 'report' | 'clear'

export interface AiMessage {
  id?: string
  role: string
  content: string
  references?: AiReference[]
  feedback?: AiVote
}

interface AiEvent { eventType: string, eventData: unknown }
interface Question { sessionId: string, question: string, regenerateMessageId?: string }
interface Answer { content: string, tools: unknown[], messageId?: string, references?: AiReference[] }
export class AnswerCancellation {
  aborted = false
  receivedEvent = false
  abortRequest?: () => void

  abort() {
    this.aborted = true
    this.abortRequest?.()
  }
}
type ChunkTask = UniApp.RequestTask & {
  onChunkReceived?: (listener: (event: { data: ArrayBuffer }) => void) => void
}
declare const wx: {
  canIUse: (feature: string) => boolean
  getSystemInfoSync: () => { SDKVersion?: string }
  request: (options: UniApp.RequestOptions) => ChunkTask
}

function supportsWechatChunks() {
  if (wx.canIUse('request.object.enableChunked'))
    return true
  const [major = 0, minor = 0, patch = 0] = (wx.getSystemInfoSync().SDKVersion ?? '').split('.').map(Number)
  return major > 2 || (major === 2 && (minor > 20 || (minor === 20 && patch >= 2)))
}

function bytesToString(chunk: Uint8Array) {
  let result = ''
  for (let offset = 0; offset < chunk.length; offset += 4096)
    result += String.fromCharCode(...chunk.subarray(offset, offset + 4096))
  return result
}

function decode(bytes: string) {
  return decodeURIComponent(bytes.replace(/[\s\S]/g, char => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`))
}

/** 等到完整 SSE 帧后再解码，中文字符可以跨越网络分片。 */
function readEvents(onEvent: (event: AiEvent) => void) {
  let buffer = ''
  let stopped = false
  let problem = ''
  return {
    append(chunk: Uint8Array) {
      buffer = (buffer + bytesToString(chunk)).replace(/\r\n/g, '\n')
      const frames = buffer.split('\n\n')
      buffer = frames.pop() ?? ''
      if (buffer.length > 65536)
        throw new Error('回复片段过长')
      for (const frame of frames) {
        const data = frame.split('\n').filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
        if (!data)
          continue
        const event = JSON.parse(decode(data)) as AiEvent
        if (event.eventType === 'stop')
          stopped = true
        if (event.eventType === 'error')
          problem = String(event.eventData)
        onEvent(event)
      }
    },
    finish() {
      if (problem)
        throw new Error(problem)
      if (!stopped)
        throw new Error('回复中断，请重新打开会话查看已保存的内容')
    },
  }
}

function weixinStream(body: Question, signal: AnswerCancellation, onEvent: (event: AiEvent) => void): Promise<number> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('已停止生成'))
      return
    }
    const events = readEvents(onEvent)
    let sawChunk = false
    const task = wx.request({
      url: `${getApiHost()}/api/aigc/stream`,
      method: 'POST',
      data: body,
      header: { 'Authorization': useUserStore().token, 'Content-Type': 'application/json' },
      responseType: 'arraybuffer',
      dataType: 'text',
      enableChunked: true,
      timeout: 200000,
      success: (response) => {
        try {
          if (response.statusCode === 401) {
            resolve(401)
            return
          }
          if (response.statusCode !== 200) {
            const failure = JSON.parse(decode(bytesToString(new Uint8Array(response.data as ArrayBuffer)))) as { msg?: string }
            throw new Error(failure.msg ?? '学习助手暂不可用')
          }
          if (!sawChunk && response.data instanceof ArrayBuffer)
            events.append(new Uint8Array(response.data))
          events.finish()
          resolve(200)
        }
        catch (error) {
          reject(error)
        }
      },
      fail: () => reject(new Error(signal.aborted ? '已停止生成' : '回复连接已断开')),
      complete: () => { signal.abortRequest = undefined },
    })
    signal.abortRequest = () => task.abort()
    task.onChunkReceived?.(({ data }) => {
      sawChunk = true
      try {
        // 认证失败等 JSON 响应会在 success 中处理。
        events.append(new Uint8Array(data))
      }
      catch (error) {
        reject(error)
        task.abort()
      }
    })
  })
}

export async function streamAnswer(body: Question, signal: AnswerCancellation, onEvent: (event: AiEvent) => void) {
  // #ifdef MP-WEIXIN
  if (supportsWechatChunks()) {
    let status = await weixinStream(body, signal, onEvent)
    if (status === 401 && !signal.aborted && await ensureFreshSession())
      status = await weixinStream(body, signal, onEvent)
    if (status === 401)
      throw new Error('登录已失效，请重新登录')
    return
  }
  // #endif

  const answer = await post<Answer>('/api/aigc/answer', body, { timeout: 200000, toast: false, cancellation: signal })
  if (signal.aborted)
    return
  onEvent({ eventType: 'data', eventData: answer.content })
  for (const tool of answer.tools)
    onEvent({ eventType: 'param', eventData: tool })
  onEvent({ eventType: 'references', eventData: answer.references ?? [] })
  if (answer.messageId)
    onEvent({ eventType: 'message', eventData: answer.messageId })
}
