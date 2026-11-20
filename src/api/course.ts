/**
 * 课程和搜索数据由小程序 BFF 提供，公开接口支持未登录访问。
 * 响应字段对齐 BFF 的 `CourseCardView`、`CourseDetailView` 和 `CategoryView`。
 * ID 按字符串保留，金额单位为分。用 `pageNo * pageSize < total` 判断是否还有下一页。
 */

import type { PageResult } from './types'
import type { RequestOptions } from '@/utils/request'
import { get } from '@/utils/request'
import { COURSE_API_PREFIX, SEARCH_API_PREFIX } from './prefix'

/* ------------------------------------------------------------------
   类型定义（对齐后端 VO）
   ------------------------------------------------------------------ */

/** 课程卡片，对齐 BFF 的 `CourseCardView`。 */
export interface CourseCard {
  /** 雪花 id（**字符串**，不要 Number()） */
  id: string
  /** 课程名 */
  name: string
  /** 封面图地址；后端可能给相对路径或空串，页面用纯色块兜底 */
  coverUrl: string
  /** 1-直播课，2-录播课 */
  courseType: number
  /** 0-付费，1-免费 */
  free: number
  /** 价格，单位**分**；0 表示免费 */
  price: number
  /** 后端算好的展示串，如 `"199.00"`（避免前端浮点误差） */
  priceText: string
  /** 总节数（含练习），与 `course.section_num` 一致 */
  sectionNum: number
  /** 评价得分，45 代表 4.5 星 */
  score: number
  /** 星级展示值，如 4.5（后端已换算，别自己除 10） */
  scoreText: number
  /** 课程总时长（秒）；库里是 `zerofill` 列，后端已转成数字 */
  mediaDuration: number
}

/** 讲师（对应后端 `TeacherView`） */
export interface CourseTeacher {
  id: string
  name: string
  icon: string | null
  intro: string | null
}

/** 目录节点（对应后端 `CatalogueNode`，两级树） */
export interface CatalogueNode {
  id: string
  name: string
  /** 1-章，2-节，3-测试 */
  type: number
  /** 是否支持试看 */
  trailer: boolean
  /** 小节时长（秒） */
  mediaDuration: number
  children: CatalogueNode[]
}

/** 课程详情（对应后端 `CourseDetailView`） */
export interface CourseDetail extends CourseCard {
  /** 一/二/三级分类名（未设置时为 null） */
  categories: { first: string | null, second: string | null, third: string | null }
  teachers: CourseTeacher[]
  /** 完整目录；页面若只想要目录，用 {@link fetchCourseSections} 单独拉更省流量 */
  catalogues: CatalogueNode[]
  /** 当前用户是否已拥有该课程（未登录时恒为 false） */
  purchased: boolean
  introduction?: string
  audience?: string
  validMonths?: number | null
}

/**
 * 目录（章 → 小节）—— 页面渲染用的形状。
 *
 * <p>后端给的是两级树 `CatalogueNode[]`，这里刻意**转成页面已有的形状**
 * （`chapters` 而不是 `children`、`duration` 而不是 `mediaDuration`），
 * 目的是让课程详情页的模板一行都不用改：映射只做一次，且只在这一个文件里。
 */
export interface CourseSection {
  /** 章名 */
  name: string
  /** 小节列表 */
  chapters: { id: string, name: string, /** 时长（秒） */ duration: number, free?: boolean }[]
}

/** 分类（对应后端 `CategoryView` 的字段子集） */
export interface Category {
  id: string
  name: string
  parentId: string
  /** 1/2/3 级 */
  level: number
}

export interface CategoryNode extends Category {
  children?: CategoryNode[]
}

/* ------------------------------------------------------------------
   对外接口
   ------------------------------------------------------------------ */

/**
 * 精品好课（按评分倒序）。
 * 接口：`GET /api/course/recommend/best`
 */
export function fetchBestCourses(limit = 6): Promise<CourseCard[]> {
  return get<CourseCard[]>(`${COURSE_API_PREFIX}/recommend/best`, { limit })
}

/**
 * 新课推荐（按发布时间倒序）。
 * 接口：`GET /api/course/recommend/new`
 */
export function fetchNewCourses(limit = 6): Promise<CourseCard[]> {
  return get<CourseCard[]>(`${COURSE_API_PREFIX}/recommend/new`, { limit })
}

/** 列表/搜索共用的查询参数 */
export interface CourseQuery {
  keyword?: string
  categoryId?: string
  sort?: 'default' | 'new' | 'hot'
  pageNo?: number
  pageSize?: number
}

/** 分页结果（页面侧形状，`hasMore` 已算好） */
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
 * <h3>为什么要按 keyword 分流到两个接口</h3>
 * 后端把"浏览列表"和"关键词搜索"拆成了两个端点，**契约不同**：
 * <ul>
 *   <li>无关键词 → `GET /api/course/list?categoryId=&sort=&pageNo=&pageSize=`；
 *       分类/排序都在服务端生效。</li>
 *   <li>有关键词 → `GET /api/search/courses?key=&...`。`key` **必填**（1~32 字符），
 *       空串会返回 **400**（后端有意不做"空关键词返回全表"，理由见
 *       `search.service.searchCourses` 的注释）。</li>
 * </ul>
 * 分流写在这里而不是让页面自己判断：页面只管"有没有关键词"，怎么打是这一层的事。
 *
 * <p>`pageSize` 在这里**夹到 1~50**：后端 schema 的上限是 50，超了直接 400。
 * 与其让调用方踩一次 400，不如在客户端把越界值收进合法区间（页面写 100 时得到 50 条，
 * 而不是整页报错）。
 */
export function fetchCoursePage(
  options: CourseQuery = {},
  requestOptions?: Pick<RequestOptions, 'auth' | 'toast'>,
): Promise<CoursePage> {
  const { keyword, categoryId, sort = 'default', pageNo = 1, pageSize = 10 } = options

  const safePageNo = Math.max(1, Math.trunc(pageNo))
  const safePageSize = Math.min(50, Math.max(1, Math.trunc(pageSize)))
  const key = keyword?.trim()

  const params = {
    categoryId,
    sort,
    pageNo: safePageNo,
    pageSize: safePageSize,
    // 搜索接口用 `key`，课程列表接口没有这个参数 —— 分流后各自只带自己认识的字段
    ...(key ? { key } : {}),
  }

  const url = key ? `${SEARCH_API_PREFIX}/courses` : `${COURSE_API_PREFIX}/list`

  return get<PageResult<CourseCard>>(url, params, requestOptions).then(page => ({
    // 后端保证 `list` 一定是数组（`total === 0` 时返回 `[]`），这里仍兜一层：
    // 页面 `v-for` 拿到 undefined 会直接渲染崩，而这个兜底只有一行
    list: page.list ?? [],
    pageNo: page.pageNo,
    pageSize: page.pageSize,
    total: page.total,
    // BFF 的课程列表可能省略 pages，从页码和总数计算。
    hasMore: page.pageNo * page.pageSize < page.total,
  }))
}

/** 只需要一页课程列表时可省略分页元数据。 */
export function fetchCourseList(options: CourseQuery = {}): Promise<CourseCard[]> {
  return fetchCoursePage({ pageSize: 20, ...options }).then(page => page.list)
}

/**
 * 课程详情。
 * 接口：`GET /api/course/detail/:id`（可选登录：带 token 时会多一个 `purchased`）
 *
 * <p>下架/待上架课程后端返回 **404**（`课程不存在或已下架`），
 * 请求层会把它变成一次 toast + 一个 reject，页面据此显示"课程不存在"。
 */
export function fetchCourseDetail(id: string): Promise<CourseDetail> {
  return get<CourseDetail>(`${COURSE_API_PREFIX}/detail/${id}`)
}

/**
 * 课程目录（两级树）。
 * 接口：`GET /api/course/detail/:id/catalogues`
 *
 * <p>为什么单独一个端点：详情接口的数据量大，而目录要等到用户展开"课程目录"
 * 才需要。后端把它拆出来就是为了按需拉取（详情里其实也带了一份 `catalogues`，
 * 页面按需拉这个端点是为了不把详情响应撑大）。
 */
export function fetchCourseSections(id: string): Promise<CourseSection[]> {
  return get<CatalogueNode[]>(`${COURSE_API_PREFIX}/detail/${id}/catalogues`)
    .then(nodes => (nodes ?? []).map(node => ({
      name: node.name,
      chapters: (node.children ?? []).map(child => ({
        id: child.id,
        name: child.name,
        duration: child.mediaDuration,
        // 后端字段叫 `trailer`（是否支持试看），页面叫 `free`；只在这里映射一次
        free: child.trailer,
      })),
    })))
}

/**
 * 一级分类列表。
 * 接口：`GET /api/course/categories?level=1`
 *
 * <h3>为什么固定带 `level=1`</h3>
 * 不带参数时后端返回**全部启用分类**（三个层级扁平平铺，几百条）。
 * 直接拿去渲染横向标签栏，会得到"Java / 前端 / 后端 / Java基础 / 语法"这种
 * 层级混杂的一排 —— 这不是数据错，是层级信息被拍平了。
 * 页面的分类栏只有一层，所以只要一级分类；二级/三级属于"级联选择器"场景
 * （要用时调 `level=2&parentId=xx` 或 `/categories/tree`，接口都在）。
 */
export function fetchCategories(): Promise<Category[]> {
  return get<Category[]>(`${COURSE_API_PREFIX}/categories`, { level: 1 })
}

export function fetchCategoryTree(): Promise<CategoryNode[]> {
  return get<CategoryNode[]>(`${COURSE_API_PREFIX}/categories/tree`)
}

/**
 * 热门搜索词。
 * 接口：`GET /api/search/hot?limit=10`
 *
 * 从 BFF 的 `list` 字段取词，页面按顺序展示。可选的 `scored` 字段仅在请求 `withScore=true` 时返回。
 */
export function fetchTrending(limit = 10): Promise<string[]> {
  return get<{ list: string[], scored?: { keyword: string, score: number }[] }>(
    `${SEARCH_API_PREFIX}/hot`,
    { limit },
  ).then(res => res.list ?? [])
}

/* ------------------------------------------------------------------
   展示辅助（页面共用的纯函数）
   ------------------------------------------------------------------ */

/** 封面占位色板：浅底、彼此区分度够，和主色/强调色同族 */
const PALETTE = ['#e8f0fe', '#ffece5', '#e6f7f1', '#fdf3e0', '#eee8fd']

/**
 * 封面占位色：按 id 稳定取色，避免每次渲染颜色乱跳。
 *
 * <p>⚠️ id 是**字符串**，不能像以前那样 `Math.abs(id)` 取模。
 * 这里用一个极简的多字符哈希（`h * 31 + code`）把字符串映射到色板下标：
 * 同一个 id 永远同色（这是本函数的唯一要求），不需要密码学强度。
 * 用 `>>> 0` 保证中间结果是 32 位无符号整数，避免溢出成负数再取模得到负下标。
 */
export function coverColor(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  }
  return PALETTE[hash % PALETTE.length]!
}

/**
 * 课程卡片的副标题（`42 节 · 4.5 分`）。
 *
 * 列表接口提供节数与评分，讲师信息来自课程详情。
 */
export function courseMeta(course: Pick<CourseCard, 'sectionNum' | 'score' | 'scoreText'>): string {
  const parts: string[] = []
  if (course.sectionNum > 0) {
    parts.push(`${course.sectionNum} 节`)
  }
  // score 为 0 表示"还没有人评价"，显示 `0 分` 会让人以为评分极差
  if (course.score > 0) {
    parts.push(`${course.scoreText} 分`)
  }
  return parts.join(' · ') || '暂无评价'
}

/** 讲师名（详情页用）：多个讲师用顿号连接，没有则给一个中性文案 */
export function teacherText(course: Pick<CourseDetail, 'teachers'>): string {
  const names = (course.teachers ?? []).map(t => t.name).filter(Boolean)
  return names.length > 0 ? names.join('、') : '讲师待定'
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
