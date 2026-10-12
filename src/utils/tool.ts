import dayjs from 'dayjs'
import duration from 'dayjs/plugin/duration'

dayjs.extend(duration)

/** upperAlpha 的起始索引模式：0 表示从 0 开始，1（默认）表示从 1 开始 */
export type AlphaIndexType = 0 | 1

/**
 * 数字转大写字母（A、B、C、D ...）
 * @param num  数字
 * @param type 起始索引模式，0 表示 num 本身就是索引；其他/不传表示 num 从 1 开始
 * @returns 对应的大写字母，越界返回空字符串
 * @example
 * upperAlpha(1)      // 'A'
 * upperAlpha(1, 0)   // 'B'
 * upperAlpha(4)      // 'D'
 */
export function upperAlpha(num: number, type: AlphaIndexType = 1): string {
  const n = type === 0 ? num : num - 1
  // A-Z 共 26 个字母，越界返回空串
  if (!Number.isInteger(n) || n < 0 || n > 25)
    return ''
  return String.fromCharCode(65 + n)
}

/**
 * 秒数转 `hh : mm : ss`
 * @param time 秒数（number 或可转成数字的字符串）
 * @example
 * timeFormat(3661) // '01 : 01 : 01'
 */
export function timeFormat(time: number | string): string {
  const seconds = Number(time)

  if (!Number.isFinite(seconds) || seconds <= 0) {
    return '00 : 00 : 00'
  }

  const dur = dayjs.duration(seconds, 'seconds')

  const hour = String(Math.floor(dur.asHours())).padStart(2, '0')
  const minute = String(dur.minutes()).padStart(2, '0')
  const second = String(dur.seconds()).padStart(2, '0')

  return `${hour} : ${minute} : ${second}`
}

/**
 * 金额转换：分 -> 元（保留两位小数）
 * @param item 金额（单位：分），可为空
 * @example
 * amountConversion(12345) // '123.45'
 * amountConversion(null)  // '0'
 */
export function amountConversion(item?: number | null): string {
  let amount = '0'
  if (item) {
    amount = (item / 100).toFixed(2)
  }
  return amount
}
