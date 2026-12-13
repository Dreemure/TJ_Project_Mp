# 天机学堂 · 小程序端

自实现黑马「天机学堂」的小程序端，基于 **uni-app + uni-helper 工具链 + Vite 5**，
用 `vite-plugin-uni-pages` 做文件路由、`uview-pro` 做 UI、Pinia 做状态。

> **只讲怎么跑**请直接看 [`docs/uni-helper-getting-started.md`](docs/uni-helper-getting-started.md) ——
> 那里有完整的三步启动、7 个已知坑与排错速查。本文只给概览。

## 技术栈

| 类型 | 技术 |
|:--|:--|
| 运行时 | uni-app 3.0.0（目标端：**微信小程序**）、Vue 3.4、TypeScript 5.9 |
| 构建 | Vite 5.2 + `@dcloudio/vite-plugin-uni`，脚本经 `@uni-helper/unh` 包装 |
| 路由 | `@uni-helper/vite-plugin-uni-pages`（**文件路由**，由 `src/pages/**` 生成 `pages.json`） |
| 状态 | Pinia 2.2 + `pinia-plugin-persistedstate` |
| UI | **uview-pro**（唯一的 UI 库）、UnoCSS、scss |
| 请求 | **`@uni-helper/uni-network`**（支付接口用它）、uni 原生 `uni.request`（通用请求层） |
| 时间 | **dayjs**（含 `duration` / `relativeTime` 插件） |
| 工程化 | ESLint 10（`@uni-helper/eslint-config`）、`vue-tsc`、Vitest |

> ⚠️ **没有** PrimeVue / GSAP / vue-hooks-plus / Httptransport / SHA3 / ECDSA。
> 前三个是**用户端（Protal）**与**管理端（Admin）**的技术栈，后三个已随死代码清理删除。
> 本表的这份说明是刻意写的 —— `README` 早期版本曾把用户端的技术栈错抄到这里。

## 功能模块

| 模块 | 页面 | 说明 |
|:--|:--|:--|
| 首页与分类 | `pages/index`、`pages/category/index` | 课程推荐、四个快捷入口、分级分类 |
| 课程与搜索 | `pages/course/`、`pages/search/index` | 搜索、分页、课程介绍、目录与收藏 |
| 购物车 | `pages/cart/index` | 勾选、全选、移出和结算 |
| 订单 | `pages/order/` | 确认订单、免费报名、微信支付、支付结果和订单管理 |
| 学习 | `pages/learning/` | 学习进度、课程目录、试看与断点续播 |
| 登录 | `pages/login/index` | **微信一键登录** + **手机号一键登录**（`open-type="getPhoneNumber"`） |
| 我的 | `pages/my/` | 订单及学习概览、课程收藏、个人资料、联系客服（微信小程序） |
| 分享 | 首页、分类、课程列表/详情 | 微信小程序分享给好友 / 朋友圈；H5 用浏览器自身分享 |

## 目录结构

```text
src/
├── api/          # 请求层与 BFF 接口封装
├── assets/       # 需要参与构建的图片/样式
├── components/   # 跨页面通用组件
├── config/       # 环境选择与常量（BFF 地址集中在这里）
├── pages/        # 文件路由页面，构建时生成 pages.json
├── preview/      # 预览相关页面/组件
├── static/       # 原样拷贝的静态资源
├── stores/       # Pinia 状态
├── types/        # 类型声明
└── utils/        # 工具函数
docs/             # 启动、安全、目录结构等专题文档
test/             # 请求层检查脚本（pnpm test）
public/           # 不经过构建的公共资源
```

## 快速开始

```powershell
pnpm install
pnpm dev:h5                                     # H5 开发 http://localhost:5173
pnpm build:h5                                   # 产物 dist/build/h5
pnpm preview:h5                                 # H5 构建预览 http://localhost:4174

# 构建微信小程序（直调 uni CLI，绕开 unh 的依赖检查）
node_modules\.bin\uni.cmd build -p mp-weixin    # 产物 dist/build/mp-weixin
```

H5 本地模式可直接体验全部页面。课程目录和搜索使用 BFF 数据。购物车、收藏、演示订单、资料和学习记录保存在当前浏览器。微信支付和点播需要正式的小程序与服务端配置。

用微信开发者工具打开 `dist/build/mp-weixin`。
⚠️ 开发者工具需**已登录**（否则报 `errcode=41001`）；`appid` 是占位值，真机预览需换成你自己的。

分享、朋友圈、客服按钮只在微信小程序端生效；H5 没有等价的原生入口。

已知未接（受外部配置限制，未编造）：

- **订阅消息**：需要微信公众平台申请模板 id 并由后端下发，当前在
  `src/pages/order/result.vue` 留 TODO，不静默请求授权；
- **微信支付端到端**：需要商户号与正式证书，当前保留原支付流程；
- **购物车 → 确认订单**：跳转参数（`ids`、`source=cart`）已串联，可用 H5 本地模式走通。

## 接口与后端

小程序连 **MP BFF**（`TJ_Project_Mp_Api`）。BFF 负责微信身份、移动端模型和会话，
再通过 Java 网关访问领域服务：

```
小程序 ──HTTPS + BFF JWT──> TJ_Project_Mp_Api（Elysia）
                                  ├── BFF 自有 ──> mp_account / Redis 会话
                                  └── 短 TTL RS256 ──> Java Gateway
                                                        ├─ course/search
                                                        ├─ learning/trade/pay
                                                        └─ user
```

后端地址在 `src/config/env.ts` 里按环境配置（开发默认 `http://127.0.0.1:8080`）。H5 本地模式通过 Vite 将同源的 `/api` 请求代理到这个端口。

**为什么保留 BFF**：微信登录、openid、手机号账号、移动端展示模型和会话轮换是小程序特有逻辑；
课程、学习、订单、价格和支付状态仍由 Java 领域服务负责，避免形成第二套业务数据库访问。

## 安全

小程序端**不使用 mTLS，也不使用请求签名**——前者是平台做不到，后者是权衡后不值得做。
完整论证（含平台限制的直接证据与替代方案）见
[`docs/miniprogram-security.md`](docs/miniprogram-security.md)。

认证数据统一走 `src/utils/storage.ts`（带 TTL），只落盘 token/refresh token 与
`id/name/icon`；手机号、openId **不落盘**，旧明文键启动时清理。客户端不做加密，
原因与两端边界见 [`docs/local-storage.md`](docs/local-storage.md)。

## 文档

- [`docs/uni-helper-getting-started.md`](docs/uni-helper-getting-started.md) —— **跑起来 + 踩坑**
- [`docs/miniprogram-security.md`](docs/miniprogram-security.md) —— 安全边界
- [`docs/local-storage.md`](docs/local-storage.md) —— 本地存储、TTL 与 token 落盘边界
- [`docs/project-structure.md`](docs/project-structure.md) —— 目录结构与请求层
- [`docs/README.md`](docs/README.md) —— 文档索引

## 环境变量

只列变量名、默认值与用途，不包含任何真实密钥。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `VITE_API_HOST` | `development`/`test` 为 `http://127.0.0.1:8080`；`production` 为 `https://mp-api.example.com`；H5 本地 `.env.h5-local` 设为 `/` | 构建期覆盖 BFF 地址，末尾斜杠会被去掉；H5 本地走同源 `/api` 代理 |

> 微信小程序发布时，`VITE_API_HOST` 必须是微信后台已配置的 HTTPS 合法域名。真机联调请填设备可访问的局域网地址。

## 验证命令

```powershell
pnpm run type-check    # vue-tsc --noEmit
pnpm run lint          # eslint .
pnpm test              # 请求层检查脚本（node test/run-request-check.mjs）
node_modules\.bin\uni.cmd build -p mp-weixin
node_modules\.bin\uni.cmd build -p h5
```

CI：`.github/workflows/ci.yaml` 会执行类型检查、lint 与构建；本地命令以上面的为准。

> **只跑 lint 不够**：模板里的类型错误 lint 查不出来，`type-check` 必须一起跑。

## 许可

本项目采用 [MIT License](LICENSE) 开源。

Copyright (c) 2026 TJ Project contributors

本项目最初用于学习与技术研究，部分业务场景复刻自黑马程序员「天机学堂」课程项目；第三方依赖、课程素材与商标仍归各自权利人所有。

## 漏洞报告

漏洞报告方式与支持版本见 [SECURITY.md](SECURITY.md)。
