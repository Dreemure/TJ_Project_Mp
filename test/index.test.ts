/**
 * 单元测试：纯函数工具集。
 *
 * 为什么先测这两个文件：
 *   它们是页面里**最容易算错**、又最容易写出边界问题的部分（时长格式化、金额分转元、
 *   字母序号），且不依赖 uni 运行时 —— 与用户端 `TJ_Project_Protal` 里同一份实现保持一致的行为。
 */
import { describe, expect, it } from 'vitest'

import { computeSha3Hash } from '../src/utils/sha3Helper'
import { amountConversion, timeFormat, upperAlpha } from '../src/utils/tool'

describe('upperAlpha', () => {
  it('默认从 1 开始计数（1 → A）', () => {
    expect(upperAlpha(1)).toBe('A')
    expect(upperAlpha(26)).toBe('Z')
  })

  it('type=0 时按索引计数（0 → A，1 → B）', () => {
    expect(upperAlpha(0, 0)).toBe('A')
    expect(upperAlpha(1, 0)).toBe('B')
  })

  it('越界返回空串而不是 undefined', () => {
    expect(upperAlpha(0)).toBe('')
    expect(upperAlpha(27)).toBe('')
    expect(upperAlpha(1.5)).toBe('')
  })
})

describe('timeFormat', () => {
  it('把秒数格式化成 hh : mm : ss', () => {
    expect(timeFormat(3661)).toBe('01 : 01 : 01')
    expect(timeFormat(0)).toBe('00 : 00 : 00')
  })

  it('非法输入回落到全 0，不抛异常', () => {
    expect(timeFormat('abc')).toBe('00 : 00 : 00')
    expect(timeFormat(-1)).toBe('00 : 00 : 00')
  })
})

describe('amountConversion', () => {
  it('后端金额单位是分，展示要除以 100', () => {
    expect(amountConversion(12345)).toBe('123.45')
    expect(amountConversion(100)).toBe('1.00')
  })

  it('空值返回 "0"（与用户端 `TJ_Project_Protal/src/utils/tool.ts` 完全一致的行为）', () => {
    // 注意这里是 '0' 而不是 '0.00'：两端共用同一份实现，小程序端不做"更漂亮"的改动，
    // 否则同一张订单在两个端会显示成不同的字符串。
    expect(amountConversion(null)).toBe('0')
    expect(amountConversion(undefined)).toBe('0')
    expect(amountConversion(0)).toBe('0')
  })
})

describe('computeSha3Hash', () => {
  it('输出 64 位小写十六进制（与后端登录摘要口径一致）', () => {
    const hash = computeSha3Hash('admin')
    expect(hash).toHaveLength(64)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('相同输入稳定同值（登录可复现）', () => {
    expect(computeSha3Hash('admin')).toBe(computeSha3Hash('admin'))
    expect(computeSha3Hash('admin')).not.toBe(computeSha3Hash('admin2'))
  })
})
