/**
 * 学习接口（小程序端）—— **已接小程序自己的后端**（Elysia）。
 *
 * <p>与 `api/course.ts` 的差别：学习数据是**强个人数据**，后端这一组路由挂了
 * `authGuard`，必须带有效 token（未登录返回 401，请求层会清 token 并跳登录页）。
 *
 * <h3>⚠️ token 与 Java 侧不通用</h3>
 * 这里要的是 `TJ_Project_Mp_Server` 自己签发的 token（HS256，`iss=tj-mp-server`）。
 * 拿 Java 网关发的 token 来调，报的是"签发方不匹配"—— 是**预期行为**，不是配置错了。
 * 两边共用同一套 MySQL/Redis，但 token 各自签发、互不认可（见
 * `TJ_Project_Mp_Server/docs/diff-vs-java.md` 2.2 节）。
 */

import type { PageResult } from './types'
import { get } from '@/utils/request'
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

/**
 * 一次拉回的学习记录条数上限（后端 `pageSize` 上限就是 50）。
 * 单用户的学习记录量级是几十条，一页够用；真出现超过 50 条的用户，
 * 需要把学习中心改造成分页列表 —— 那属于页面改造，不是这里能悄悄兜住的，
 * 所以这个限制写在注释里而不是"看起来没有上限"。
 */
const PAGE_SIZE = 50

/**
 * 我的课程。
 * 接口：`GET /api/learning/my-courses` 🔒
 *
 * <h3>为什么不按 `status` 分两次请求</h3>
 * 后端支持 `status=1`（在学）/`status=2`（已学完），看起来正好对应两个页签。
 * 但那个口径会漏数据：`status` 还有 **0 未学习**（买了没看）和
 * **3 已失效**（过期）。只查 1 和 2 的话，"刚报名还没开始学的课"
 * 在两个页签里都不出现 —— 用户会以为课没买到。
 *
 * 所以这里**只请求一次**（不带 status），拿到全部后在本地分桶：
 * `status === 2` 进"已学完"，其余（未学习/学习中/已失效）都进"在学"。
 * 好处有两个：请求数从 2 降到 1；页签上的计数（`overview[t].length`）
 * 与列表内容天然一致（两次请求的话，两个 tab 的数字来自不同快照）。
 */
export function fetchMyLearning(): Promise<LearningOverview> {
  return get<PageResult<LearningItem>>(`${LEARNING_API_PREFIX}/my-courses`, {
    pageNo: 1,
    pageSize: PAGE_SIZE,
  }).then((page) => {
    const list = page.list ?? []
    return {
      learning: list.filter(item => item.status !== 2),
      finished: list.filter(item => item.status === 2),
    }
  })
}
