/**
 * 学习接口（小程序端）—— **已接小程序自己的后端**（Elysia）。
 *
 * <p>与 `api/course.ts` 的差别：学习数据是**强个人数据**，后端这一组路由挂了
 * `authGuard`，必须带有效 token（未登录返回 401，请求层会清 token 并跳登录页）。
 *
 * <h3>⚠️ token 与 Java 侧不通用</h3>
 * 这里要的是 `TJ_Project_Mp_Api` 自己签发的 token（HS256，`iss=tj-mp-server`）。
 * Java 网关 token 由 BFF 在服务端生成，不返回小程序。学习数据仍由 Java
 * tj-learning 服务负责，BFF 只做协议映射（见 `TJ_Project_Mp_Api/docs/diff-vs-java.md`）。
 */

import type { PageResult } from './types'
import { readPreviewCourses } from '@/preview/account'
import { isLocalH5Preview } from '@/preview/mode'
import { get, post } from '@/utils/request'
import { LEARNING_API_PREFIX } from './prefix'

/** 学习进度（对应后端 `MyCourseView`） */
export interface LearningItem {
  /** 学习记录 id（`learning_lesson.id`） */
  lessonId: string
  /** 课程 id —— 卡片 key、跳详情、取色都用它（不是 lessonId） */
  courseId: string
  courseName: string
  coverUrl: string
  /** 0-未学习 1-学习中 2-已学完 3-已失效 */
  status: number
  /** 已学完的小节数 */
  learnedSections: number
  /** 总小节数 */
  totalSections: number
  /** 0~100 的整数百分比，**服务端算好**，前端不要再算一遍 */
  progressPercent: number
  latestSectionId: string | null
  /** 最近学习时间，`YYYY-MM-DD HH:mm:ss`（库里原样，不做时区换算） */
  latestLearnTime: string | null
  /** 学习有效期截止时间；null 表示永久有效 */
  expireTime: string | null
  /** 是否已过期（服务端按 `expireTime` **实时**判断，不是只看 status） */
  expired: boolean
}

/** 学习中心数据（页面的两个页签） */
export interface LearningOverview {
  /** 在学 */
  learning: LearningItem[]
  /** 已学完 */
  finished: LearningItem[]
}

export interface SectionProgress {
  sectionId: string
  moment: number
  finished: boolean
}

export interface CourseProgress {
  learnedSections: number
  totalSections: number
  progressPercent: number
  latestSectionId: string | null
  sections: SectionProgress[]
}

interface ProgressReceipt extends SectionProgress {
  learnedSections: number
  progressPercent: number
}

export function fetchCourseProgress(courseId: string): Promise<CourseProgress> {
  return get<CourseProgress>(
    `${LEARNING_API_PREFIX}/progress/${encodeURIComponent(courseId)}`,
    undefined,
    { toast: false },
  )
}

export function fetchPlaybackUrl(courseId: string, sectionId: string): Promise<{ mediaUrl: string }> {
  return get<{ mediaUrl: string }>(
    `${LEARNING_API_PREFIX}/playback/${encodeURIComponent(courseId)}/${encodeURIComponent(sectionId)}`,
    undefined,
    { toast: false },
  )
}

export function saveSectionProgress(
  courseId: string,
  progress: SectionProgress,
): Promise<ProgressReceipt> {
  return post<ProgressReceipt>(`${LEARNING_API_PREFIX}/progress`, { courseId, ...progress }, { toast: false })
}

/**
 * 一页学习记录 + 分页信息。
 *
 * <p>⚠️ 页签计数原来直接取 `overview[t.key].length`，而它等于"本页里落进这个桶的条数"。
 * 一旦后端有第二页，那个数字就会**静默变小**（用户有 60 门在学，页签只显示 50），
 * 所以这一版把分页信息一并返回，页面据此显示"加载更多"与已加载条数（见 `pages/learning/index.vue`）。
 */
export interface LearningPage extends LearningOverview {
  /**
   * 后端**过滤掉"课程已删除"之后**的总条数（不是本页条数）——
   * 所以 `total` 不一定等于 `learning.length + finished.length`（那只数了本页）。
   */
  total: number
  /** 本页页码（后端回显） */
  pageNo: number
  /** 后端**实际生效**的每页条数（传大了会被 `PAGE_SIZE_MAX` 夹小，所以以回显为准） */
  pageSize: number
  /** 还有下一页 */
  hasMore: boolean
}

/**
 * 一次拉回的学习记录条数上限（后端 `PAGE_SIZE_MAX` 默认就是 50，传更大也会被夹到 50）。
 */
const PAGE_SIZE = 50

/**
 * 跨页循环的页数上限。
 *
 * <p>10 页 × 50 = **500 条**，这不是随便取的：后端 `learning.service.myCourses` 里
 * 先用 `LIMIT 500`（`SCAN_LIMIT`）把学习记录捞回来再在内存里分页，
 * 所以任何用户的 `total` 都不会超过 500 —— 超过 10 页是后端契约变了，
 * 那时宁可停在这里（下面的循环本身就是防御性的，正常永远走不到上限）。
 */
const MAX_PAGES = 10

/**
 * 我的课程（**一页**）。
 * 接口：`GET /api/learning/my-courses` 🔒
 *
 * <h3>为什么不按 `status` 分两次请求</h3>
 * 后端支持 `status=1`（在学）/`status=2`（已学完），看起来正好对应两个页签。
 * 但那个口径会漏数据：`status` 还有 **0 未学习**（买了没看）和
 * **3 已失效**（过期）。只查 1 和 2 的话，"刚报名还没开始学的课"
 * 在两个页签里都不出现 —— 用户会以为课没买到。
 *
 * 所以这里**只请求一次**（不带 status），拿到后在本地分桶：
 * `status === 2` 进"已学完"，其余（未学习/学习中/已失效）都进"在学"。
 * 好处有两个：请求数从 2 降到 1；页签上的计数（`overview[t].length`）
 * 与列表内容天然一致（两次请求的话，两个 tab 的数字来自不同快照）。
 *
 * @param pageNo 页码，从 1 开始（"加载更多"传上一页 + 1）
 */
export async function fetchMyLearning(pageNo = 1): Promise<LearningPage> {
  const demoCourses = isLocalH5Preview ? readPreviewCourses() : undefined
  const page = demoCourses
    ? { list: demoCourses.slice((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE), pageNo, pageSize: PAGE_SIZE, total: demoCourses.length }
    : await get<PageResult<LearningItem>>(`${LEARNING_API_PREFIX}/my-courses`, { pageNo, pageSize: PAGE_SIZE })
  const list = page.list ?? []
  const current = page.pageNo ?? pageNo
  const size = page.pageSize || PAGE_SIZE
  const total = page.total ?? list.length
  return {
    learning: list.filter(item => item.status !== 2),
    finished: list.filter(item => item.status === 2),
    total,
    pageNo: current,
    pageSize: size,
    /**
     * ⚠️ 用 `pageNo * pageSize < total` 判断，不要用 `page.list.length === PAGE_SIZE`：
     * 前者是后端文档（`docs/api.md` §1.1）给的口径，后者在"最后一页刚好满"时会多请求一页空的。
     * 也不能用 `pages` 字段 —— 这个接口**根本不返回它**（见 `api/types.ts` 的说明）。
     */
    hasMore: current * size < total,
  }
}

/**
 * 我的课程（**全部页**）。
 *
 * <p>给「我的」页的三个统计数字用：那里要的是"我一共有几门在学/学完"，
 * 只数第一页会把学了 80 门课的用户显示成 50，而页面上看不出任何截断痕迹。
 *
 * <p>为什么可以放心循环：单用户的学习记录量级是几十条，正常一次就取完；
 * 真到 500 条时后端自己也只捞得回 500 条（`SCAN_LIMIT`），见 {@link MAX_PAGES}。
 */
export async function fetchAllMyLearning(): Promise<LearningOverview> {
  const learning: LearningItem[] = []
  const finished: LearningItem[] = []

  for (let pageNo = 1; pageNo <= MAX_PAGES; pageNo++) {
    const page = await fetchMyLearning(pageNo)
    learning.push(...page.learning)
    finished.push(...page.finished)
    if (!page.hasMore) {
      break
    }
  }

  return { learning, finished }
}
