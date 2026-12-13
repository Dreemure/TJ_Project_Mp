import type { CourseCard } from '@/api/course'
import type { LearningItem } from '@/api/learning'
import type { UserInfo } from '@/stores/user'
import { getStorage, setStorage } from '@/utils/storage'

const PROFILE_KEY = 'tj.h5-preview.profile'
const COURSES_KEY = 'tj.h5-preview.courses'

const exampleCourse: LearningItem = {
  lessonId: 'preview-example',
  courseId: '1549025085494521857',
  courseName: 'java泛型',
  coverUrl: '',
  status: 1,
  learnedSections: 3,
  totalSections: 10,
  progressPercent: 30,
  latestSectionId: null,
  latestLearnTime: null,
  expireTime: null,
  expired: false,
}

export function readPreviewProfile(): UserInfo {
  const saved = getStorage<unknown>(PROFILE_KEY)
  if (!saved || typeof saved !== 'object')
    return { name: '演示学员' }

  // 预览数据也只认展示字段：旧数据/手工写入的 cellPhone、openId 不进入内存模型。
  const candidate = saved as UserInfo
  const profile: UserInfo = {}
  if (typeof candidate.id === 'string' && candidate.id)
    profile.id = candidate.id
  if (typeof candidate.name === 'string' && candidate.name)
    profile.name = candidate.name
  if (typeof candidate.icon === 'string' && candidate.icon)
    profile.icon = candidate.icon
  return Object.keys(profile).length ? profile : { name: '演示学员' }
}

export function savePreviewProfile(profile: Pick<UserInfo, 'name' | 'icon'>): void {
  const current = readPreviewProfile()
  const safe: Pick<UserInfo, 'id' | 'name' | 'icon'> = {}
  if (current.id)
    safe.id = current.id
  if (profile.name ?? current.name)
    safe.name = profile.name ?? current.name
  if (profile.icon ?? current.icon)
    safe.icon = profile.icon ?? current.icon
  setStorage(PROFILE_KEY, safe)
}

export function readPreviewCourses(): LearningItem[] {
  const saved = getStorage<LearningItem[]>(COURSES_KEY)
  return Array.isArray(saved) ? saved : [exampleCourse]
}

export function enrollPreviewCourse(course: CourseCard): void {
  const courses = readPreviewCourses()
  if (courses.some(item => item.courseId === course.id))
    return
  courses.unshift({
    lessonId: `preview-${course.id}`,
    courseId: course.id,
    courseName: course.name,
    coverUrl: course.coverUrl,
    status: 0,
    learnedSections: 0,
    totalSections: course.sectionNum,
    progressPercent: 0,
    latestSectionId: null,
    latestLearnTime: null,
    expireTime: null,
    expired: false,
  })
  setStorage(COURSES_KEY, courses)
}
