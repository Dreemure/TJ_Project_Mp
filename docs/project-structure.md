# 目录结构与请求层

## 一、目录结构

```
TJ_Project_Mp/
├── docs/                       本文档目录
├── src/
│   ├── api/                    接口定义（按后端服务分组，前缀与用户端保持一致）
│   │   ├── prefix.ts           各服务的路径前缀常量（AUTH/USER/COURSE/SEARCH/LEARNING/TRADE/PAY/REMARK）
│   │   ├── auth.ts             微信登录 / 手机号登录（uni.login + code2session）
│   │   ├── user.ts             当前用户、更新资料
│   │   ├── course.ts           课程列表（含分页）、详情、章节、分类
│   │   ├── learning.ts         我的学习（在学/已学完）
│   │   └── pay.ts              小程序支付（**走 uni-network**，见下）
│   ├── config/
│   │   └── env.ts              环境判断与 API host（dev 默认 127.0.0.1:10010）
│   ├── pages/                  **文件路由**：目录结构即路由，不要手写 pages 数组
│   │   ├── index.vue           首页
│   │   ├── course/{list,detail}.vue
│   │   ├── learning/index.vue
│   │   ├── login/index.vue
│   │   ├── my/{index,profile}.vue
│   │   └── search/index.vue
│   ├── stores/
│   │   └── user.ts             token（`mpToken`）、userInfo、isLoggedIn
│   ├── utils/
│   │   ├── request.ts          通用请求层（uni.request 封装）
│   │   └── datetime.ts         dayjs 封装（duration / relativeTime / zh-cn）
│   ├── static/                 静态资源
│   ├── App.vue
│   └── pages.config.ts         文件路由与全局样式的配置
├── vite.config.ts              uni-helper 全家桶插件的装配处
├── uno.config.ts               原子类（**必须有 presets**，空的等于没配）
├── manifest.config.ts          应用清单（appid 等）
├── pages.config.ts             见上
└── package.json                脚本经 `unh` 包装
```

## 二、请求层设计

### 2.1 为什么有**两套**请求方式

| 用在哪 | 用什么 | 为什么 |
|:--|:--|:--|
| 通用业务接口 | `uni.request`（封装在 `utils/request.ts`） | uni 原生，各端行为最一致，依赖最少 |
| **支付接口** | **`@uni-helper/uni-network`** | 支付对接需要拦截器/超时/错误归一这类能力，`uni-network` 提供了更完整的封装 |

两套并存是**刻意的**，不是没统一。`utils/request.ts` 的注释里也写明了这一点。

### 2.2 `utils/request.ts` 做了哪些事

1. **token 自动注入**：从 Pinia store 取，放在 `Authorization` 头；
2. **统一响应解包**：后端返回 `{ code, msg, data }`，这里判断 `code` 并把 `data` 抛给调用方；
3. **401 单独处理**：**单飞（single-flight）** —— 多个请求同时 401 时只触发一次登出/跳登录，
   避免重复弹窗与重复跳转（这是并发请求下最容易出的体验问题）；
4. **调试日志**：用 `console.debug` 且带 `eslint-disable-next-line no-console`
   （本项目 eslint 只允许 `warn`/`error`）。

### 2.3 路径前缀的约定

`api/prefix.ts` 里的常量与**用户端 `TJ_Project_Protal` 逐字一致**
（如 `/course/v2/courses`）。这样两端调同一个后端接口时，
路径不会因为"手抄"而写错；将来后端调整前缀，改一处即可对齐。

## 三、与后端的边界

```
小程序 ──> TJ_Project_Mp_Server（Elysia + Node.js）
              ├── 直连 MySQL（只读课程/用户；写操作只碰自己负责的表）
              └── 直连 Redis
```

**小程序不经过 `TJ_Project_Api` 的 Java 网关**。因此：

| 事项 | 说明 |
|:--|:--|
| 认证 | Elysia **自己签发并验证 JWT**，Java 侧不参与 |
| 请求签名 | **不做**（理由见 [miniprogram-security.md](miniprogram-security.md)） |
| 接口前缀 | 沿用 `/auth`、`/course` 这类**与用户端一致的前缀**，便于对照与迁移 |
| 微信能力 | 登录（`code2session`）、手机号解密、支付二次签名**都在 Elysia 侧**，Java 侧没有 |

> Java 侧也保留了一份小程序登录/支付实现（`tj-auth`、`tj-pay`），
> 那是**为学习保留的参考实现**，小程序端实际不用它。

## 四、改代码前值得知道的约定

1. **三层样式分工**：全局 token → 页面级 → 组件级，加载顺序不能改（详见 SKILL.md）；
2. **自绘导航栏**：`navigationStyle: 'custom'` 需要 `@uni-ku/root` 提供自定义根组件，
   状态栏高度要用 `uni.getSystemInfoSync().statusBarHeight` 动态算，**不能写死**；
3. **`rpx` 与 `rem` 的基准**：本项目按 uni-app 的 `rpx` 体系，改基准会导致全站尺寸漂移；
4. **不要手写 `pages` 数组**，用 `definePage` 宏在页面里配置（见 `uni-helper-getting-started.md` 坑 4）；
5. **`uno.config.ts` 必须有 presets**，空的 `defineConfig({})` 什么都不给（坑 5）。
