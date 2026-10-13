/**
 * 时间处理（统一走 dayjs）。
 *
 * <h3>为什么集中到这里</h3>
 * 之前是各处手写 `padStart` / 除法取整来格式化（课程时长、章节序号、日期），
 * 结果是同一类格式在不同文件里有细微差别，改一处要满项目找。
 * 现在**所有**时间格式化与计算都走本文件，页面不再自己拼字符串。
 *
 * <h3>为什么用 dayjs 而不是自己写</h3>
 * <ul>
 *   <li>项目本来就依赖 dayjs（`package.json` 里已有），此前却没用起来 —— 属于"装了不用"；</li>
 *   <li>时长格式化用 `dayjs.duration` 表达意图更清楚，也不用自己处理进位；</li>
 *   <li>将来要做"3 分钟前""昨天"这类相对时间，`relativeTime` 插件直接可用，
 *       不用再手写一套（手写最容易在跨天/跨月时出错）。</li>
 * </ul>
 */

import dayjs from 'dayjs'
import duration from 'dayjs/plugin/duration'
import relativeTime from 'dayjs/plugin/relativeTime'
import 'dayjs/locale/zh-cn'

// 插件必须显式 extend，否则 dayjs.duration / fromNow 不可用
dayjs.extend(duration)
dayjs.extend(relativeTime)

// 中文本地化：相对时间（"3 分钟前"）与月份名都要用
dayjs.locale('zh-cn')

/** 常用格式，集中定义避免各处写不同的 pattern */
export const DATE_FORMAT = {
  /** 2026-10-13 */
  date: 'YYYY-MM-DD',
  /** 2026-10-13 16:06 */
  dateTime: 'YYYY-MM-DD HH:mm',
  /** 10-13 16:06（列表里省掉年份） */
  shortDateTime: 'MM-DD HH:mm',
  /** 16:06 */
  time: 'HH:mm',
} as const

/**
 * 秒 → `12:34`（分:秒）。
 *
 * <p>用于课程小节时长。⚠️ 超过 1 小时会得到 `75:00` 而不是 `1:15:00` ——
 * 这是**有意**的：小节时长极少超过 1 小时，统一成"分:秒"在列表里对齐更整齐。
 * 真有超过 1 小时的场景应改用 {@link formatDurationLong}。
 */
export function formatDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  return dayjs.duration(safe, 'seconds').format('mm:ss')
}

/**
 * 秒 → `1小时15分`（给"共 xx 节 · 约 x 小时"这类汇总用）。
 */
export function formatDurationLong(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  const d = dayjs.duration(safe, 'seconds')
  const hours = Math.floor(d.asHours())
  const minutes = d.minutes()

  if (hours <= 0) {
    return `${minutes} 分钟`
  }
  if (minutes === 0) {
    return `${hours} 小时`
  }
  return `${hours} 小时 ${minutes} 分`
}

/**
 * 格式化日期时间。
 *
 * @param value 时间（毫秒时间戳 / ISO 字符串 / Date）
 * @param pattern 格式，默认 `YYYY-MM-DD HH:mm`
 * @param fallback 值为空时返回的占位（默认 `-`，与门户/后台的占位一致）
 */
export function formatTime(
  value: string | number | Date | null | undefined,
  pattern: string = DATE_FORMAT.dateTime,
  fallback = '-',
): string {
  if (value === null || value === undefined || value === '') {
    return fallback
  }
  const d = dayjs(value)
  return d.isValid() ? d.format(pattern) : fallback
}

/**
 * 相对时间（"3 分钟前"）。
 *
 * <p>超过 30 天就直接显示日期 —— "45 天前"这种说法对用户没有意义，
 * 不如给个具体日期。
 */
export function fromNow(value: string | number | Date | null | undefined, fallback = '-'): string {
  if (value === null || value === undefined || value === '') {
    return fallback
  }
  const d = dayjs(value)
  if (!d.isValid()) {
    return fallback
  }
  return Math.abs(dayjs().diff(d, 'day')) > 30 ? d.format(DATE_FORMAT.date) : d.fromNow()
}

/** 序号补零：`1` → `01`（章节标题用，不属于时间但同样是格式化，放这里便于统一） */
export function padIndex(index: number, length = 2): string {
  return String(index).padStart(length, '0')
}

export { dayjs }
