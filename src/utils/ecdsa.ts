/**
 * ECDSA 签名工具类 (Web Crypto API 原生实现)
 * 采用曲线: P-256
 * 摘要算法: SHA-256
 * 导出格式: 签名 -> IEEE P1363 (Base64) | 公钥 -> SPKI (Base64)
 */

// ================= 内部辅助函数 =================

/**
 * ArrayBuffer 转 Base64
 */
function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return window.btoa(binary)
}

// ================= 核心导出的工具方法 =================

export interface EcdsaKeyPair {
  /** 用于签名的私钥 (请保密，通常保存在内存或 IndexedDB 中) */
  privateKey: CryptoKey
  /** 用于前端内部使用的公钥对象 */
  publicKey: CryptoKey
  /** 已经转换为 Base64 (SPKI格式) 的公钥字符串，直接发给后端 */
  publicKeyBase64: string
}

/**
 * 1. 生成 ECDSA 密钥对
 * @returns 包含私钥、公钥对象及 Base64 格式公钥的 Promise
 */
export async function generateEcdsaKeys(): Promise<EcdsaKeyPair> {
  // 生成 P-256 曲线的密钥对
  const keyPair = await window.crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true, // 设为 true 允许导出公钥
    ['sign', 'verify'],
  )

  // 导出公钥为 SPKI 格式（后端 .NET 最容易解析的格式）
  const exportedPubKey = await window.crypto.subtle.exportKey('spki', keyPair.publicKey)

  return {
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    publicKeyBase64: bufferToBase64(exportedPubKey),
  }
}

/**
 * 2. 使用私钥对字符串数据进行签名
 * @param privateKey generateEcdsaKeys 生成的私钥对象
 * @param payload 需要签名的原始字符串 (如 JSON 字符串)
 * @returns 签名的 Base64 字符串，可直接放进 HTTP Header 或 Body 发给后端
 */
export async function signData(privateKey: CryptoKey, payload: string): Promise<string> {
  const messageBytes = new TextEncoder().encode(payload)

  const signatureBuffer = await window.crypto.subtle.sign(
    { name: 'ECDSA', hash: { name: 'SHA-256' } },
    privateKey,
    messageBytes,
  )

  return bufferToBase64(signatureBuffer)
}
