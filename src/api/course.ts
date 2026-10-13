/**
 * 课程数据源（**当前为占位数据**）。
 *
 * <h3>为什么这里仍然不是真实请求</h3>
 * 前提已经变了两处：小程序端现在**有了请求层**（`utils/request.ts`）
 * 和**登录页**（`pages/login/index.vue`，对应后端 `/auth/v2/accounts/wx/login`）。
 * 但这些课程接口（`/search/**`、`/course/**`）**不在网关免认证白名单里**，
 * 必须带有效 token。而小程序的登录链路还有待补齐的部分：
 * <ul>
 *   <li>手机号一键登录：缺 access_token 缓存与 `getuserphonenumber` 调用；</li>
 *   <li>微信一键登录：缺 user 表的 openid 字段与按 openid 查询/绑定。</li>
 * </ul>
 * 也就是说 —— **登录接口已就绪，但还拿不到 token**，所以这里继续用占位数据。
 * 详见 `TJ_Project_Api/docs/miniapp-login.md`。
 *
 * <h3>接口就绪后要改什么</h3>
 * 改动范围**只有这一个文件**：把每个函数体从"返回常量"改成"调 `request()`"，
 * 页面一行都不用动（所有占位数据都必须走这里，页面里不许再复制一份）。
 *
 * <h3>字段命名对齐后端</h3>
 * 类型按照后端 VO 定义（`CourseVO` / `TrendingItemVO` 等），
 * 这样接真实接口时不会出现"字段名对不上、要在页面里到处改"的情况。
 *
 * ⚠️ 不要把这个文件里的数据当成真实业务数据，也不要在页面里再复制一份 ——
 *    所有占位数据都必须走这里，否则接接口时会漏掉页面。
 */

import { padIndex } from '@/utils/datetime'

/* ------------------------------------------------------------------
   类型定义（对齐后端 VO）
   ------------------------------------------------------------------ */

/** 课程卡片（对应后端 `CourseVO` 的列表字段） */
export interface CourseCard {
  id: number
  /** 课程名 */
  name: string
  /** 封面图地址；为空时页面用纯色块占位 */
  coverUrl?: string
  /** 讲师名 */
  teacher: string
  /** 价格，单位**分**；0 表示免费 */
  price: number
  /** 已报名人数 */
  sold: number
  /** 节数 */
  sections?: number
}

/** 课程详情（对应后端课程详情 VO） */
export interface CourseDetail extends CourseCard {
  /** 课程简介 */
  introduce?: string
  /** 适用人群 */
  usePeople?: string
  /** 详情描述 */
  detail?: string
  /** 是否已报名 */
  enrolled?: boolean
}

/** 目录节点（章 → 小节） */
export interface CourseSection {
  /** 章名 */
  name: string
  /** 小节列表 */
  chapters: { id: number, name: string, /** 时长（秒） */ duration: number, free?: boolean }[]
}

/** 分类（对应后端 `GET /course/v2/categorys/all`） */
export interface Category {
  id: number
  name: string
}

/** 热门搜索词（对应后端 `GET /search/v2/search/trending`，即 TrendingItemVO） */
export interface TrendingItem {
  keyword: string
  /** 当前热度 */
  score: number
  /** 是否热门（后端按阈值判定） */
  hot?: boolean
  /** 是否新上榜 */
  fresh?: boolean
}

/* ------------------------------------------------------------------
   占位数据
   ------------------------------------------------------------------ */

const PALETTE = ['#e8f0fe', '#ffece5', '#e6f7f1', '#fdf3e0', '#eee8fd']

/** 封面占位色：按 id 稳定取色，避免每次渲染颜色乱跳 */
export function coverColor(id: number): string {
  return PALETTE[Math.abs(id) % PALETTE.length]!
}

const ALL_COURSES: CourseCard[] = [
  {
    id: 1,
    name: 'Java零基础入门到精通',
    teacher: '李老师',
    price: 19900,
    sold: 1286,
    sections: 42,
  },
  { id: 2, name: 'Vue3 全家桶实战', teacher: '王老师', price: 0, sold: 942, sections: 30 },
  {
    id: 3,
    name: 'Spring Cloud 微服务架构',
    teacher: '张老师',
    price: 29900,
    sold: 318,
    sections: 56,
  },
  {
    id: 4,
    name: 'Python 数据分析与可视化',
    teacher: '赵老师',
    price: 0,
    sold: 205,
    sections: 24,
  },
  {
    id: 5,
    name: 'MySQL 从入门到性能优化',
    teacher: '孙老师',
    price: 15900,
    sold: 673,
    sections: 38,
  },
  {
    id: 6,
    name: 'Docker 与 Kubernetes 实战',
    teacher: '周老师',
    price: 24900,
    sold: 412,
    sections: 45,
  },
]

/* ------------------------------------------------------------------
   对外接口（签名与真实接口一致，便于替换）
   ------------------------------------------------------------------ */

/**
 * 精品好课。
 * TODO 接口：`GET /search/v2/recommend/best`
 */
export function fetchBestCourses(): CourseCard[] {
  return ALL_COURSES.slice(0, 2)
}

/**
 * 新课推荐。
 * TODO 接口：`GET /search/v2/recommend/new`
 */
export function fetchNewCourses(): CourseCard[] {
  return ALL_COURSES.slice(2, 4)
}

/**
 * 全部课程（支持关键词与分类过滤）。
 * TODO 接口：`GET /search/v2/courses/portal?key=&categoryId=&pageNo=&pageSize=`
 *
 * 这里刻意**也实现了过滤逻辑**，而不是直接返回常量 ——
 * 这样搜索页、分类页的交互现在就是真的在跑，能立刻看出筛选有没有生效。
 */
export function fetchCourseList(options: {
  keyword?: string
  categoryId?: number
  sort?: 'default' | 'new' | 'hot'
} = {}): CourseCard[] {
  const { keyword = '', categoryId, sort = 'default' } = options

  let list = [...ALL_COURSES]

  if (keyword.trim()) {
    const k = keyword.trim().toLowerCase()
    list = list.filter(c => c.name.toLowerCase().includes(k) || c.teacher.includes(k))
  }

  if (categoryId !== undefined) {
    // 占位数据里没有真实分类归属，用 id 取模模拟"按分类筛选"
    list = list.filter(c => c.id % 4 === categoryId % 4)
  }

  if (sort === 'new')
    list.sort((a, b) => b.id - a.id)
  if (sort === 'hot')
    list.sort((a, b) => b.sold - a.sold)

  return list
}

/** 分页结果（与后端分页响应 `PageVO` 的形状对齐） */
export interface CoursePage {
  list: CourseCard[]
  /** 当前页码（1 起） */
  pageNo: number
  pageSize: number
  /** 总条数 */
  total: number
  /** 是否还有下一页 */
  hasMore: boolean
}

/**
 * 分页查询课程（供**无限加载**使用）。
 *
 * TODO 接口：`GET /search/v2/courses/portal?key=&categoryId=&pageNo=&pageSize=`
 *     真实实现就是把参数原样透传给后端，再把 `PageVO` 映射成 {@link CoursePage}。
 *
 * <h3>占位数据怎么模拟"永远有下一页"</h3>
 * 真实环境课程成千上万，翻不到底；而占位数据只有 6 条，如果老老实实返回
 * 6 条就结束了，"无限加载"的交互根本验不出来。所以这里的做法是：
 * <ol>
 *   <li>先用筛选条件得到基础集合；</li>
 *   <li>再把基础集合**循环复制**到 `SIMULATED_TOTAL` 条，并给每次复制出来的课程
 *       生成新的 id 与略微变化的报名人数；</li>
 *   <li>然后按 `pageNo` 正常切片。</li>
 * </ol>
 * 这样"上拉加载 → 返回下一页 → 直到 total 才提示没有更多"的**完整交互链路**
 * 现在就能跑通，接真实接口时把这一段删掉即可（它被限制在这一个函数里）。
 */
const SIMULATED_TOTAL = 60

export function fetchCoursePage(options: {
  keyword?: string
  categoryId?: number
  sort?: 'default' | 'new' | 'hot'
  pageNo?: number
  pageSize?: number
} = {}): CoursePage {
  const { pageNo = 1, pageSize = 10 } = options

  const base = fetchCourseList(options)

  // 把基础集合铺到 SIMULATED_TOTAL 条；base 为空时直接返回空页
  const expanded: CourseCard[] = []
  if (base.length > 0) {
    for (let round = 0; expanded.length < SIMULATED_TOTAL; round++) {
      base.forEach((course) => {
        if (expanded.length >= SIMULATED_TOTAL)
          return
        expanded.push(
          round === 0
            ? course
            : {
                ...course,
                // id 必须唯一：列表的 key 用它，重复会让小程序渲染错乱
                id: course.id + (round + 1) * 1000,
                sold: course.sold + round * 37,
              },
        )
      })
    }
  }

  const start = (pageNo - 1) * pageSize
  const list = expanded.slice(start, start + pageSize)

  return {
    list,
    pageNo,
    pageSize,
    total: expanded.length,
    hasMore: start + list.length < expanded.length,
  }
}

/**
 * 课程详情。
 * TODO 接口：`GET /course/v2/courses/{id}`
 */
export function fetchCourseDetail(id: number): CourseDetail | null {
  const base = ALL_COURSES.find(c => c.id === id)
  if (!base)
    return null
  return {
    ...base,
    introduce: '从零开始，手把手带你掌握核心知识点，配套实战项目与课后练习。',
    usePeople: '零基础想转行、在校学生、需要系统补基础的开发同学',
    detail: '课程按知识点拆分为多个小节，每节配一个可动手的练习。学完能独立完成一个完整项目。',
    enrolled: false,
  }
}

/**
 * 课程目录。
 * TODO 接口：`GET /course/v2/courses/{id}/sections`（或详情里一并返回）
 */
export function fetchCourseSections(id: number): CourseSection[] {
  const base = ALL_COURSES.find(c => c.id === id)
  const total = base?.sections ?? 20
  const perChapter = 4
  const chapterCount = Math.max(2, Math.ceil(total / perChapter))

  return Array.from({ length: chapterCount }, (_, ci) => ({
    name: `第 ${padIndex(ci + 1)} 章 · ${
      ['环境准备与快速上手', '核心语法与常用 API', '进阶特性与原理', '项目实战与部署'][ci % 4]
    }`,
    chapters: Array.from({ length: perChapter }, (_, si) => ({
      id: (ci + 1) * 100 + si + 1,
      name: `${ci + 1}-${si + 1} 小节内容`,
      duration: 600 + si * 180,
      // 每章第一节设为免费试看，这是课程详情页的常见做法
      free: si === 0,
    })),
  }))
}

/**
 * 分类列表。
 * TODO 接口：`GET /course/v2/categorys/all`（取一级分类）
 */
export function fetchCategories(): Category[] {
  return [
    { id: 1, name: 'Java' },
    { id: 2, name: '前端' },
    { id: 3, name: 'Python' },
    { id: 4, name: 'AI' },
    { id: 5, name: '大数据' },
    { id: 6, name: '运维' },
  ]
}

/**
 * 热门搜索词。
 * TODO 接口：`GET /search/v2/search/trending`
 * （该接口已实现，见 `TJ_Project_Api` 的 `SearchController#queryTrendingItems`，
 *   返回 `TrendingItemVO`：keyword / score / hot / fresh）
 */
export function fetchTrending(): TrendingItem[] {
  return [
    { keyword: 'Java', score: 1286, hot: true },
    { keyword: 'Vue3', score: 942, hot: true },
    { keyword: 'Spring Cloud', score: 618, fresh: true },
    { keyword: 'Python', score: 512 },
    { keyword: 'MySQL 优化', score: 407 },
    { keyword: 'Docker', score: 356, fresh: true },
    { keyword: '算法', score: 298 },
    { keyword: 'Redis', score: 264 },
  ]
}

/** 分 → 元；0 分显示「免费」。全项目统一走这里，避免各页面各写一份格式化 */
export function formatPrice(price: number): string {
  return price === 0 ? '免费' : `¥${(price / 100).toFixed(2)}`
}

/**
 * 秒 → 「12:34」。
 *
 * <p>曾经是手写 `Math.floor(seconds / 60)` + `padStart`，现已统一走 `dayjs.duration`
 * （见 `utils/datetime.ts`）。这里**转出去**而不是让各页面改 import 路径：
 * 时长格式化在语义上属于"课程"这个领域概念，页面从 `@/api/course` 拿是合理的，
 * 而具体实现（dayjs）是实现细节，不该泄漏到页面。
 */
export { formatDuration } from '@/utils/datetime'
