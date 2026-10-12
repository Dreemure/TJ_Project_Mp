/**
 * 课程数据源（**当前为占位数据**）。
 *
 * <h3>为什么这里不是真实请求</h3>
 * 后端网关的免认证白名单（`tj-gateway` 的 `tj.auth.exclude-path`）只放行登录、
 * 文档这类接口，`/search/**` 与 `/course/**` 都**要求带 token**。
 * 而小程序端的登录流程还没接（要后端提供 code2session 换 token 的接口），
 * 所以现在发真实请求会一律 401。
 *
 * 与其把 401 当成"没数据"，这里用一个集中的占位模块把**页面结构与交互**先做完，
 * 并把每个函数对应的真实接口写在注释里。接口就绪后的改动范围是**这一个文件**：
 * 把函数体从"返回常量"改成"调 `request()`"，页面一行都不用动。
 *
 * <h3>字段命名对齐后端</h3>
 * 类型按照后端 VO 定义（`CourseVO` / `TrendingItemVO` 等），
 * 这样接真实接口时不会出现"字段名对不上、要在页面里到处改"的情况。
 *
 * ⚠️ 不要把这个文件里的数据当成真实业务数据，也不要在页面里再复制一份 ——
 *    所有占位数据都必须走这里，否则接接口时会漏掉页面。
 */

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
    name: `第 ${String(ci + 1).padStart(2, '0')} 章 · ${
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

/** 秒 → 「12:34」 */
export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}
