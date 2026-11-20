/**
 * 环境配置。
 *
 * <p>与门户 `TJ_Project_Protal/src/config/proxy.ts`、后台 `TJ_Project_Admin/src/config/proxy.ts`
 * 的做法保持一致：**地址集中在一处**，页面与 api 层都不硬编码域名。
 *
 * <p>小程序没有 `.env` 的运行时注入（构建期 `import.meta.env` 会内联），
 * 所以这里按 `import.meta.env.MODE` 选环境，并允许用 `VITE_API_HOST` 覆盖 ——
 * 联调时改环境变量即可，不用改代码。
 *
 * <h3>⚠️ 这里连的是 MP BFF，不是 Java 网关</h3>
 * 小程序的公开入口是 `TJ_Project_Mp_Api`（Elysia + Node.js，默认 `:8080`）。
 * BFF 使用自己的 HS256 用户 token，并代表当前用户通过 Java 网关访问课程、搜索、
 * 学习、订单、支付和用户领域服务。小程序不直接持有 Java token，也不直连 Java 数据库。
 * 架构与路径映射见 `TJ_Project_Mp_Api/docs/architecture.md`。
 *
 * H5 本地预览使用同源 `/api`，由 Vite 代理到 BFF。微信端使用构建时配置的 BFF 根地址。
 */

/** 支持的环境 */
export type EnvName = 'development' | 'test' | 'production'

interface EnvConfig {
  /** BFF 根地址 */
  apiHost: string
  /** 是否打印请求日志 */
  debug: boolean
}

/**
 * 各环境的默认 BFF 地址。
 * 微信端发布时使用微信后台已配置的 HTTPS 地址。回环地址用于本机开发工具，
 * 真机联调通过 `VITE_API_HOST` 配置设备可以访问的地址。
 */
const ENVS: Record<EnvName, EnvConfig> = {
  development: {
    // 与 TJ_Project_Mp_Api 的 .env 默认值一致（PORT=8080，HOST=0.0.0.0）
    apiHost: 'http://127.0.0.1:8080',
    debug: true,
  },
  test: {
    apiHost: 'http://127.0.0.1:8080',
    debug: true,
  },
  production: {
    // 发布微信端时通过 VITE_API_HOST 设置 BFF 的 HTTPS 合法域名。
    apiHost: 'https://mp-api.example.com',
    debug: false,
  },
}

/** 当前环境：未知 MODE 一律回退到 development（而不是抛异常，避免整个应用起不来） */
export function getEnvName(): EnvName {
  const mode = import.meta.env.MODE
  if (mode === 'production' || mode === 'test') {
    return mode
  }
  return 'development'
}

export function getEnvConfig(): EnvConfig {
  const override = import.meta.env.VITE_API_HOST
  const base = ENVS[getEnvName()]
  return override ? { ...base, apiHost: override } : base
}

/** 后端地址（不带尾斜杠）。请求层与上传地址都从这里取 */
export function getApiHost(): string {
  return getEnvConfig().apiHost.replace(/\/+$/, '')
}

/** 是否输出调试日志 */
export function isDebug(): boolean {
  return getEnvConfig().debug
}
