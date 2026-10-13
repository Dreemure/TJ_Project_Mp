/**
 * 学习接口（小程序端）。
 *
 * <p>当前为占位数据 —— 原因与 `api/course.ts` 相同：这些接口不在网关白名单里，
 * 需要有效 token，而登录链路还有待补齐（见 `TJ_Project_Api/docs/miniapp-login.md`）。
 */

import type { CourseCard } from './course'

/** 学习进度（对应后端学习记录 VO） */
export interface LearningItem extends CourseCard {
  /** 已学完的小节数 */
  learnedSections: number
  /** 总小节数 */
  totalSections: number
  /** 最近学习时间（ISO 字符串；页面用 dayjs 格式化） */
  lastLearnTime?: string
}

/** 学习中心数据 */
export interface LearningOverview {
  /** 在学 */
  learning: LearningItem[]
  /** 已学完 */
  finished: LearningItem[]
}

/**
 * 我的课程。
 * TODO 接口：`GET /learning/v2/learning/lessons`（或 `/learning/v2/user/courses`）
 */
export function fetchMyLearning(): LearningOverview {
  return {
    learning: [
      {
        id: 1,
        name: 'Java零基础入门到精通',
        teacher: '李老师',
        price: 19900,
        sold: 1286,
        sections: 42,
        learnedSections: 18,
        totalSections: 42,
        // 用相对时间展示（"3 小时前"），所以给近几天的值
        lastLearnTime: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      },
      {
        id: 6,
        name: 'Docker 与 Kubernetes 实战',
        teacher: '周老师',
        price: 24900,
        sold: 412,
        sections: 45,
        learnedSections: 5,
        totalSections: 45,
        lastLearnTime: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
      },
    ],
    finished: [
      {
        id: 2,
        name: 'Vue3 全家桶实战',
        teacher: '王老师',
        price: 0,
        sold: 942,
        sections: 30,
        learnedSections: 30,
        totalSections: 30,
        lastLearnTime: new Date(Date.now() - 40 * 24 * 3600 * 1000).toISOString(),
      },
    ],
  }
}
