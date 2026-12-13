import type { CourseCard } from './course'
import type { PageResult } from './types'
import { isLocalH5Preview } from '@/preview/mode'
import { get, put } from '@/utils/request'
import { getStorage, setStorage } from '@/utils/storage'

export interface FavoriteCourse {
  courseId: string
  name: string
  coverUrl: string
  savedAt: string
}

const endpoint = '/api/favorites'
const previewKey = 'tj.h5-preview.favorites'

function readPreviewFavorites(): FavoriteCourse[] {
  const value = getStorage<unknown>(previewKey)
  return Array.isArray(value) ? value as FavoriteCourse[] : []
}

export async function listFavorites(pageNo: number, pageSize = 10): Promise<PageResult<FavoriteCourse>> {
  if (!isLocalH5Preview)
    return get<PageResult<FavoriteCourse>>(endpoint, { pageNo, pageSize })
  const all = readPreviewFavorites()
  const offset = (pageNo - 1) * pageSize
  return { list: all.slice(offset, offset + pageSize), total: all.length, pageNo, pageSize }
}

export async function isFavorite(courseId: string): Promise<boolean> {
  if (isLocalH5Preview)
    return readPreviewFavorites().some(item => item.courseId === courseId)
  const result = await get<{ saved: boolean }>(`${endpoint}/${encodeURIComponent(courseId)}`)
  return result.saved
}

export async function setFavorite(course: Pick<CourseCard, 'id' | 'name' | 'coverUrl'>, saved: boolean): Promise<void> {
  if (!isLocalH5Preview) {
    await put(`${endpoint}/${encodeURIComponent(course.id)}`, { saved })
    return
  }
  const remaining = readPreviewFavorites().filter(item => item.courseId !== course.id)
  if (saved) {
    remaining.unshift({
      courseId: course.id,
      name: course.name,
      coverUrl: course.coverUrl,
      savedAt: new Date().toISOString(),
    })
  }
  setStorage(previewKey, remaining)
}
