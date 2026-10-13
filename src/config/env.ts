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
 * <h3>⚠️ 这里连的是「小程序自己的后端」，不是 Java 网关</h3>
 * 小程序端**不经过** `TJ_Project_Api` 的 Spring Cloud Gateway。它有自己的后端
 * `TJ_Project_Mp_Server`（Elysia + Node.js，默认 `:8080`），直连同一套 MySQL/Redis，
 * 但**自己签发并验证 token**（HS256，`iss=tj-mp-server`）。
 * 两者路径、token 互不通用：老项目里的 `/auth/v2/**`、`/search/v2/**` 打不通这个服务，
 * 反过来也一样。差异清单见 `TJ_Project_Mp_Server/docs/diff-vs-java.md`。
 *
 * 为什么必须换掉 Java 网关（而不是"顺手也留着"）：网关的免认证白名单只放行登录类接口，
 * `/course/**`、`/search/**` 都要求 token，而小程序在拿到 token 之前什么都读不了 ——
 * 首页会是一片空白。这也是当初决定给小程序单独写后端的原因。
 */

/** 支持的环境 */
export type EnvName = 'development' | 'test' | 'production'

interface EnvConfig {
  /** 后端地址（小程序只能访问**已在微信后台配置过的**合法域名，见下方 ⚠️） */
  apiHost: string
  /** 是否打印请求日志 */
  debug: boolean
}

/**
 * 各环境的后端地址。
 *
 * ⚠️ 小程序与浏览器的关键差异（上线必看）：
 *   1. 微信要求所有请求域名在「开发设置 → 服务器域名」里**预先登记**，
 *      未登记会直接失败（`url not in domain list`），本地调试要勾"不校验合法域名"；
 *   2. **必须是 https**，且不能带端口（除 443）—— 所以生产环境这里应填 https 域名；
 *   3. 开发工具的"不校验合法域名"只在开发版生效，体验版/正式版一律校验。
 *
 * ⚠️ 对照第 2 条看本地配置：`http://127.0.0.1:8080` **只可能在开发工具里跑通**
 * （`127.0.0.1` 还要求勾了"不校验合法域名"，且真机上 127.0.0.1 指向手机自己）。
 * 真机联调要把 `VITE_API_HOST` 指到局域网 IP 或内网穿透地址。
 */
const ENVS: Record<EnvName, EnvConfig> = {
  development: {
    // 与 TJ_Project_Mp_Server 的 .env 默认值一致（PORT=8080，HOST=127.0.0.1）
    apiHost: 'http://127.0.0.1:8080',
    debug: true,
  },
  test: {
    apiHost: 'http://127.0.0.1:8080',
    debug: true,
  },
  production: {
    // TODO 上线前替换为已备案并登记到微信后台的 https 域名
    apiHost: 'https://api.example.com',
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
