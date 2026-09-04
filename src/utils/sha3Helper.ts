import { sha3_256 } from 'js-sha3'

/**
 * 使用 SHA3-256 对字符串进行哈希处理
 * @param message 原始字符串
 * @returns 小写的 Hex 字符串 (64位字符)
 */
export const computeSha3Hash = (message: string): string => {
  return sha3_256(message)
}
