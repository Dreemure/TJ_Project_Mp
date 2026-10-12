/**
 * 各环境接口地址。
 *
 * ⚠️ 小程序与 H5 最大的差异就是**没有浏览器**：
 *   - 微信小程序要求所有请求域名在「开发设置 → 服务器域名」里白名单化，且必须是 HTTPS；
 *   - 本地开发用 `http://localhost:10010` 时，必须在微信开发者工具里勾选
 *     「不校验合法域名」，否则 `uni.request` 直接失败。
 *
 * 网关 `tj-gateway` 端口 **10010**，路由规则 `Path=/<服务名>/**` + `StripPrefix=1`，
 * 所以 host 后面不带 `/api`（与用户端 `TJ_Project_Protal/src/config/proxy.ts` 一致）。
 */
export default {
  local: {
    host: 'http://localhost:10010',
  },
  development: {
    host: 'http://localhost:10010',
  },
  test: {
    host: 'https://tjxt-user-t.itheima.net/api',
  },
  product: {
    host: 'https://tjxt-user-t.itheima.net/api',
  },
}
