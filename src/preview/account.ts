import type { CourseCard } from '@/api/course'
import type { LearningItem } from '@/api/learning'
import type { UserInfo } from '@/stores/user'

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
  return uni.getStorageSync(PROFILE_KEY) || { name: '演示学员' }
}

export function savePreviewProfile(profile: Pick<UserInfo, 'name' | 'icon'>): void {
  const current = readPreviewProfile()
  uni.setStorageSync(PROFILE_KEY, {
    ...current,
    name: profile.name ?? current.name,
    icon: profile.icon ?? current.icon,
  })
}

export function readPreviewCourses(): LearningItem[] {
  return uni.getStorageSync(COURSES_KEY) || [exampleCourse]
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
  uni.setStorageSync(COURSES_KEY, courses)
}
