/**
 * 课程数据源 —— **已接小程序自己的后端**（`TJ_Project_Mp_Server`，Elysia）。
 *
 * <h3>这一版把占位数据全部换成了真实请求</h3>
 * 之前是"函数签名与真实接口一致、函数体返回常量"。前提已经变了：
 * 小程序不再经过 Java 网关，而是直连自己的后端，后者**自己签发 token**
 * 且课程/搜索类接口**不要求登录**（`optionalAuth`），所以"拿不到 token 就读不了课程"
 * 这个死结没有了 —— 首页在未登录状态下就能出真实数据。
 *
 * 改动范围**只有这一个文件**（外加页面里必要的取值调整）：
 * 每个函数体从"返回常量"改成了"调 `request()`"，函数名与入参形状保持不变。
 * 页面里那份"数据从哪来"的认知没有被推翻，只是数据源真的通电了。
 *
 * <h3>字段命名对齐后端</h3>
 * 类型按后端 `CourseView` / `CourseDetailView` / `CategoryView` 定义
 * （见 `TJ_Project_Mp_Server/src/services/course.service.ts`），
 * 这样接真实接口时不会出现"字段名对不上、要在页面里到处改"的情况。
 *
 * <h3>⚠️ 三个必须记住的契约</h3>
 * <ol>
 *   <li><b>所有 id 都是字符串</b>。雪花 id 是 19 位十进制（`1549025085494521857`），
 *       超过 JS 的 `Number.MAX_SAFE_INTEGER`（2^53），`Number()` 一转末几位就被静默改写，
 *       表现为"列表里有、点进去却查不到"。所以 `id` 一律 `string`，
 *       URL 里也原样拼（不要 parse 成数字再拼回去）。</li>
 *   <li><b>金额单位是分</b>（`price` 是整数），展示统一走 {@link formatPrice}；
 *       后端另外给了 `priceText`（如 `"199.00"`），需要精确串时用它。</li>
 *   <li><b>分页响应的 `hasMore` 要自己算</b>。后端 `PageResult` 里有 `pages`，
 *       但 `/api/course/list` 实际只回了 `{total, pageNo, pageSize, list}`
 *       （`course.service.listCourses` 的返回类型里没有 `pages`）。
 *       依赖 `pages` 会拿到 `undefined` 而不报错 —— 这正是"看着能跑、翻页坏掉"的典型。
 *       所以这里用 `pageNo * pageSize < total` 判断，不依赖 `pages`。</li>
 * </ol>
 *
 * ⚠️ 不要在页面里再复制一份数据或另写一份格式化：所有课程数据都必须走这里。
 */

import type { PageResult } from './types'
import { get } from '@/utils/request'
import { COURSE_API_PREFIX, SEARCH_API_PREFIX } from './prefix'

/* ------------------------------------------------------------------
   类型定义（对齐后端 VO）
   ------------------------------------------------------------------ */

/** 课程卡片（对应后端 `CourseView` 的字段子集） */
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
export function fetchCoursePage(options: CourseQuery = {}): Promise<CoursePage> {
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

  return get<PageResult<CourseCard>>(url, params).then(page => ({
    // 后端保证 `list` 一定是数组（`total === 0` 时返回 `[]`），这里仍兜一层：
    // 页面 `v-for` 拿到 undefined 会直接渲染崩，而这个兜底只有一行
    list: page.list ?? [],
    pageNo: page.pageNo,
    pageSize: page.pageSize,
    total: page.total,
    // ⚠️ 不用 page.pages —— 该接口没有这个字段，见文件头第 3 条
    hasMore: page.pageNo * page.pageSize < page.total,
  }))
}

/**
 * 按关键词取一页课程（**不分页**的便捷入口，搜索页用）。
 *
 * <p>刻意保留这个函数而不是让搜索页直接调 {@link fetchCoursePage}：
 * 搜索页没有"上拉加载"，它只需要一份列表。函数体只是对分页接口取 `.list`，
 * 所以两条路径的参数拼装、错误处理完全一致，不存在"两份实现跑偏"。
 */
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

/**
 * 热门搜索词。
 * 接口：`GET /api/search/hot?limit=10`
 *
 * <h3>返回值是**纯字符串数组**，不是对象数组</h3>
 * 后端返回 `{ list: ["Java", "前端"], scored?: [{keyword, score}] }` ——
 * `list` 里就是词本身。之前页面按 `{keyword, score, hot, fresh}` 渲染
 * （那是 Java 侧 `TrendingItemVO` 的形状），在这边**没有对应的字段**：
 * 热度分值只在传 `withScore=true` 时才有，且没有"是否热门/是否新上榜"这种标记。
 * 所以类型从"对象数组"改成 `string[]`，页面直接用词本身渲染 ——
 * 与其编造 hot/fresh 标记，不如把它们去掉（序号本身就是热度暗示）。
 *
 * <p>Redis 不可用时后端返回**内置兜底词**，不会 500，所以这里不需要降级分支。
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
 * <p>为什么要有这个函数：列表页原来显示的是「讲师 + 在学人数」，
 * 而这两个字段**后端列表接口一个都不返回**（`CourseView` 里没有 teacher/sold，
 * 讲师只在课程详情里查）。与其在页面里写"假装有数据"的占位，
 * 不如换成后端真实给了的 `sectionNum` / `scoreText`。
 * 格式化集中在 API 层，四个页面（首页/列表/搜索）的卡片副标题才会一致。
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
