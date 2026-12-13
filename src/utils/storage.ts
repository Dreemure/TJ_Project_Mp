/**
 * 本地存储统一封装：`getStorage` / `setStorage` / `removeStorage` + TTL。
 *
 * <h3>为什么需要它</h3>
 * 旧代码直接调 `uni.setStorageSync`，键名、过期时间、敏感字段全靠调用方自觉。
 * 结果是 token 和整份用户资料（含手机号、openId）被 pinia 持久化插件明文落盘，
 * 且没有任何过期约束。这里把三件事收口到一个入口：
 * <ol>
 *   <li>统一读写 + 异常兜底（Storage 满、被禁用时不抛到页面）；</li>
 *   <li>可选的 TTL：写入 `{ __tjStorage, expiresAt, data }` 信封，读时惰性删除过期项；</li>
 *   <li>敏感字段白名单由调用方（目前只有 `stores/user.ts`）负责，本封装不猜业务字段。</li>
 * </ol>
 *
 * <h3>⚠️ 这不是加密存储（不要误读）</h3>
 * H5 落在 `localStorage`，微信小程序落在 `wx` Storage：两者都能被拿到设备的人、
 * 开发者工具或同源/同小程序内的任意脚本整体读出。把 AES key 也存在同一 Storage，
 * 只是把明文换成"明文 + 同柜子的钥匙"，属于伪加密，所以这里**不做**。
 * 微信端没有 Web Crypto / Keychain / Keystore；H5 端即使使用 Web Crypto AES-GCM，
 * 密钥仍必须留在同源可读的位置，无法抵御同一威胁模型。真正的边界是：
 * <b>敏感字段不落盘</b>（手机号、openId 不写）、<b>令牌短 TTL + 可吊销</b>。
 * 详见 `docs/local-storage.md` 与 `docs/miniprogram-security.md`。
 *
 * <h3>兼容旧数据</h3>
 * 读取时若发现没有信封的原始值（旧版本直接 `setStorageSync` 的对象/数组），
 * 按"永不过期"原样返回；下一次 `setStorage` 会写成新信封。因此本封装可以逐步替换
 * 旧调用点，不需要一次性迁移全部 key。
 */

/** 信封标记；换版本时改这里，旧信封会被当成普通对象读出（保守行为） */
const ENVELOPE_MARK = '__tjStorage'
const ENVELOPE_VERSION = 1

interface StorageEnvelope<T> {
  [ENVELOPE_MARK]: number
  /** 过期时间戳（毫秒）；null = 永不过期 */
  expiresAt: number | null
  data: T
}

export interface StorageSetOptions {
  /**
   * 相对当前时间的有效期（毫秒）。
   *
   * <p>`<= 0`、`NaN` 或不传都表示永不过期（与"立即过期"区分开：
   * 调用方要立即失效请直接 `removeStorage`）。
   */
  ttl?: number
}

function hasStorageApi(): boolean {
  return typeof uni !== 'undefined'
    && typeof uni.getStorageSync === 'function'
    && typeof uni.setStorageSync === 'function'
    && typeof uni.removeStorageSync === 'function'
}

function isEnvelope(value: unknown): value is StorageEnvelope<unknown> {
  return typeof value === 'object'
    && value !== null
    && (value as Record<string, unknown>)[ENVELOPE_MARK] === ENVELOPE_VERSION
    && 'data' in value
}

/**
 * 读取并返回存储值；不存在、已过期或 Storage 不可用时返回 `null`。
 *
 * <p>过期项会顺手删除，避免过期数据长期占空间。不要在读取路径里依赖
 * "返回 null 就一定是没写过" —— 旧数据被写成 `null` 时也会得到 null。
 */
export function getStorage<T>(key: string): T | null {
  if (!hasStorageApi()) {
    return null
  }

  try {
    const raw: unknown = uni.getStorageSync(key)
    if (raw === '' || raw === null || raw === undefined) {
      return null
    }

    // 旧版本没有信封：原样返回，交给下一次写入升级。
    if (!isEnvelope(raw)) {
      return raw as T
    }

    if (raw.expiresAt !== null && Date.now() >= raw.expiresAt) {
      uni.removeStorageSync(key)
      return null
    }
    return raw.data as T
  }
  catch {
    // 读取失败与"没有值"对调用方是同一件事；调用方用默认值兜底。
    return null
  }
}

/**
 * 写入存储值，可选 TTL。
 *
 * @returns 是否写入成功；Storage 不可用、配额满或序列化失败时返回 `false`。
 */
export function setStorage<T>(key: string, value: T, options: StorageSetOptions = {}): boolean {
  if (!hasStorageApi()) {
    return false
  }

  const { ttl } = options
  const expiresAt = typeof ttl === 'number' && Number.isFinite(ttl) && ttl > 0
    ? Date.now() + ttl
    : null

  const envelope: StorageEnvelope<T> = {
    [ENVELOPE_MARK]: ENVELOPE_VERSION,
    expiresAt,
    data: value,
  }

  try {
    uni.setStorageSync(key, envelope)
    return true
  }
  catch {
    return false
  }
}

/** 删除存储值；键不存在或 Storage 不可用时静默返回。 */
export function removeStorage(key: string): boolean {
  if (!hasStorageApi()) {
    return false
  }

  try {
    uni.removeStorageSync(key)
    return true
  }
  catch {
    return false
  }
}
