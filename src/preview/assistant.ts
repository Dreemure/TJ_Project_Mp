import type { AiMessage, AiVote } from '@/api/aigc'
import type { RequestOptions } from '@/utils/request'
import { getStorage, setStorage } from '@/utils/storage'

interface PreviewSession {
  id: string
  title: string
  messages: AiMessage[]
}

const SESSION_KEY = 'tj.h5-preview.assistant'

function nextId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export async function previewAssistantRequest(url: string, options: RequestOptions): Promise<unknown> {
  if (options.cancellation?.aborted)
    throw new Error('已停止生成')

  const stored = getStorage<PreviewSession[]>(SESSION_KEY)
  const sessions: PreviewSession[] = Array.isArray(stored) ? stored : []
  switch (url) {
    case '/api/aigc/capabilities':
      return { chatEnabled: true, audioEnabled: false }
    case '/api/aigc/history':
      return sessions.map(({ id, title }) => ({ id, title }))
    case '/api/aigc/session': {
      const session = { id: nextId(), title: '新会话', messages: [] }
      sessions.unshift(session)
      setStorage(SESSION_KEY, sessions)
      return { id: session.id }
    }
    case '/api/aigc/answer': {
      const data = options.data as { sessionId: string, question: string, regenerateMessageId?: string }
      const session = sessions.find(item => item.id === data.sessionId)
      if (!session)
        throw new Error('会话不存在')
      const messageId = nextId()
      const content = '可以先梳理相关概念，再找一个小例子练习。学完后试着用自己的话总结一遍。'
      if (session.messages.length === 0)
        session.title = data.question.slice(0, 24)
      if (data.regenerateMessageId && session.messages.at(-1)?.id === data.regenerateMessageId)
        session.messages.pop()
      else
        session.messages.push({ role: 'user', content: data.question })
      session.messages.push({ id: messageId, role: 'assistant', content })
      setStorage(SESSION_KEY, sessions)
      return { content, tools: [], messageId }
    }
    case '/api/aigc/stop':
      return
  }

  const path = /^\/api\/aigc\/session\/([^/]+)(\/feedback)?$/.exec(url)
  const index = sessions.findIndex(item => item.id === path?.[1])
  const session = sessions[index]
  if (!session)
    throw new Error('会话不存在')

  if (options.method === 'GET')
    return session.messages
  if (options.method === 'DELETE') {
    sessions.splice(index, 1)
  }
  else if (path?.[2]) {
    const data = options.data as { messageId: string, vote: AiVote }
    const message = session.messages.find(item => item.id === data.messageId)
    if (message)
      message.feedback = data.vote === 'clear' ? undefined : data.vote
  }
  else {
    const data = options.data as { title: string }
    session.title = data.title.trim()
  }
  setStorage(SESSION_KEY, sessions)
}
