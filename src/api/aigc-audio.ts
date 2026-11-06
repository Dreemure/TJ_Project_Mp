import { getApiHost } from '@/config/env'
import { useUserStore } from '@/stores/user'

export function transcribeAudio(filePath: string): Promise<string> {
  return new Promise((resolve, reject) =>
    uni.uploadFile({
      url: `${getApiHost()}/api/aigc/audio/stt`,
      filePath,
      name: 'audioFile',
      header: { authorization: `Bearer ${useUserStore().token}` },
      timeout: 60000,
      success: (response) => {
        try {
          const result = JSON.parse(response.data) as { code: number, msg?: string, data: string }
          if (response.statusCode !== 200 || result.code !== 200)
            throw new Error(result.msg ?? '语音识别失败')
          resolve(result.data)
        }
        catch (e) {
          reject(e)
        }
      },
      fail: () => reject(new Error('语音上传失败，请稍后重试')),
    }),
  )
}
export function synthesizeSpeech(text: string): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) =>
    uni.request({
      url: `${getApiHost()}/api/aigc/audio/speech`,
      method: 'POST',
      data: { text },
      header: { authorization: `Bearer ${useUserStore().token}` },
      responseType: 'arraybuffer',
      timeout: 60000,
      success: (response) => {
        const contentType = String(
          response.header?.['content-type'] ?? response.header?.['Content-Type'] ?? '',
        )
        if (response.statusCode !== 200 || !contentType.startsWith('audio/')) {
          reject(new Error('语音服务暂不可用'))
          return
        }
        resolve(response.data as ArrayBuffer)
      },
      fail: () => reject(new Error('语音加载失败，请稍后重试')),
    }),
  )
}

// 录音管理器是全局实例，只登记一次回调。
let recorder: ReturnType<typeof uni.getRecorderManager> | undefined
let pending: { resolve: (path: string) => void, reject: (error: Error) => void } | undefined
export function recordAudio(): Promise<string> {
  if (pending)
    return Promise.reject(new Error('正在录音'))
  if (!recorder) {
    recorder = uni.getRecorderManager()
    recorder.onStop((result) => {
      const task = pending
      pending = undefined
      task?.resolve(result.tempFilePath)
    })
    recorder.onError(() => {
      const task = pending
      pending = undefined
      task?.reject(new Error('无法录音，请检查麦克风权限'))
    })
  }
  return new Promise((resolve, reject) => {
    pending = { resolve, reject }
    try {
      recorder!.start({ format: 'mp3', duration: 60000 })
    }
    catch (e) {
      pending = undefined
      reject(e)
    }
  })
}
export function stopRecording() {
  if (pending)
    recorder?.stop()
}
