# 目录结构与请求层

## 一、目录结构

```
TJ_Project_Mp/
├── docs/                       本文档目录
├── src/
│   ├── api/                    接口定义（按**后端业务分组**；前缀是 Elysia 的 /api/**，与用户端**故意不同**）
│   │   ├── prefix.ts           各分组前缀常量（API/AUTH/PROFILE/COURSE/SEARCH/LEARNING/ORDER/PAY；**没有 REMARK**，理由见文件末尾注释）
│   │   ├── auth.ts             微信登录 / 手机号登录（uni.login + code2session）
│   │   ├── user.ts             当前用户、更新资料
│   │   ├── course.ts           课程列表（含分页）、详情、章节、分类
│   │   ├── learning.ts         我的学习（在学/已学完）
│   │   └── pay.ts              小程序支付（**走 uni-network**，见下）
│   ├── config/
│   │   └── env.ts              环境判断与 API host（dev 默认 `http://127.0.0.1:8080`，即 **Elysia 后端**；10010 是**已废弃**的 Java 网关端口，配它只会连不上）
│   ├── pages/                  **文件路由**：目录结构即路由，不要手写 pages 数组
│   │   ├── index.vue           首页
│   │   ├── course/{list,detail}.vue
│   │   ├── learning/index.vue
│   │   ├── login/index.vue
│   │   ├── my/{index,profile}.vue
│   │   └── search/index.vue
│   ├── stores/
│   │   └── user.ts             token / refresh（`tj.auth.session`）、白名单 userInfo、isLoggedIn
│   ├── utils/
│   │   ├── request.ts          通用请求层（uni.request 封装）
│   │   ├── storage.ts          本地存储封装（get/set/remove + TTL，见 local-storage.md）
│   │   └── datetime.ts         dayjs 封装（duration / relativeTime / zh-cn）
│   ├── static/                 静态资源
│   ├── App.vue
│   └── main.ts                 应用入口（装配 Pinia，并引入 base.scss）
├── vite.config.ts              uni-helper 全家桶插件的装配处
├── uno.config.ts               原子类（**必须有 presets**，空的等于没配）
├── manifest.config.ts          应用清单（appid 等）
├── pages.config.ts             见上
└── package.json                脚本经 `unh` 包装
```

### 样式和代码可读性

- 页面的尺寸、间距和布局优先使用静态 UnoCSS 类名。小程序尺寸用明确的 `rpx`，例如 `p-24rpx` 和 `h-80rpx`。
- 全局主题变量、默认样式和复用动画在 `src/assets/base.scss`。组件 SCSS 用于伪元素、复杂选择器和平台差异，每行一条声明。
- TypeScript 每行一个语句，复杂分支用具名条件和清楚的控制流表达。Vue 模板中的兄弟节点分行，复杂计算移到脚本。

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
3. **401 处理：先续期、再登出（都是单飞）**
   - **续期**：访问令牌只有 30 分钟。收到 401 时，用 `refreshToken` 调
     `POST /api/auth/refresh` 换新的一对令牌，然后**重放原请求**（用户无感）；
   - **单飞（single-flight）**：并发 401 只发**一次**刷新，所有等待者共享结果。
     ⚠️ 这不是优化而是**正确性要求** —— 后端的 refresh token 是一次性 + 带重放检测的，
     并发各刷各的会让后端判定凭证泄露并**吊销整条会话链**（用户被强制下线）；
   - 只有**刷新失败**（凭证真失效）才清 token + 跳登录，且只跳一次；
     刷新遇到**网络异常**（transient）时保留登录态，不把用户踢下线；
4. **429 限流**：给出"操作过于频繁，请 N 秒后再试"的可读提示（秒数来自后端 `Retry-After`），
   **不自动重试**（自动重试只会让限流变成"延迟更久的限流"）；
5. **调试日志**：用 `console.debug` 且带 `eslint-disable-next-line no-console`
   （本项目 eslint 只允许 `warn`/`error`）。

> 支付那条链路（`api/pay.ts`）自己不做刷新，而是复用 `ensureFreshSession()` ——
> 单飞入口**全局只有一处**，两条链路各写一套就会互相作废。
>
> 这套逻辑的实测（并发 401 只刷一次、刷新失败才登出、429 不重试）见
> `test/request-refresh.check.ts`，跑法：**`pnpm test`**（`pnpm run check:request` 是同一个命令的别名）。
>
> ⚠️ 三点必看：
> 1. 它要 `TJ_Project_Mp_Api` **真的在跑**，并按 `test/request-refresh.check.ts` 头部
>    配好"假微信入口 + 调小的限流阈值"；服务端没起来时它会明确说"登录链路不可用"
>    并以退出码 1 结束 —— **不会假装通过**；
> 2. 原来的 `pnpm test` 指向 `vitest`，而 vitest 4 要 `vite/module-runner`（Vite 6+ 才有），
>    本项目锁 Vite 5 —— 那条命令**从来没跑起来过**，等于必须通过的检查上挂着一条永远不跑的测试。
>    现在换成上面这个真正会跑的入口（`test/index.test.ts` 那条断言模板 logo 的脚手架用例已删）；
> 3. 检查会**真的登录一次**，因此在 `tj_user.mp_account` 留一行 mock 账号，
>    清理 SQL 写在 `test/request-refresh.check.ts` 头部。

### 2.3 路径前缀的约定

> ⚠️ **这里原先写的是"与用户端 `TJ_Project_Protal` 逐字一致"，那是过期的。**
> 小程序改为直连自己的后端之后，两者的前缀**是故意不同的** ——
> 照抄门户那份只会得到 404。

`api/prefix.ts` 现在是**小程序后端（Elysia）路由表的镜像**：

| | 用户端（Java 网关） | 小程序（Elysia） |
|:--|:--|:--|
| 课程 | `/course/v2/courses`（网关 `StripPrefix=1`） | **`/api/course/list`** |
| 用户资料 | `/user/v2/users/me` | **`/api/profile/`** |
| 订单 | `/trade/**` | **`/api/order/**`** |
| 前缀来源 | `tj-gateway` 的路由表 | `TJ_Project_Mp_Api` 的 `new Elysia({ prefix })` |

**权威清单**是 `TJ_Project_Mp_Api/docs/api.md`；两边逐项差异见
`TJ_Project_Mp_Api/docs/diff-vs-java.md` §2.1。

**为什么保留 `API_PREFIX` 这个中间量**：后端所有业务路由都在 `/api` 下，
写成一个常量后"改前缀"只有一处；各分组常量拼出来是 `/api/course` 这种完整值，
接口文件直接拿去用，不需要再关心前缀怎么来的。

## 三、与后端的边界

```
小程序 ──> TJ_Project_Mp_Api（Elysia BFF）
              ├── mp_account / Redis（BFF 身份与会话状态）
              └── Java Gateway -> course/search/learning/trade/pay/user
```

**小程序的公开入口是 BFF，不直接持有 Java token**。因此：

| 事项 | 说明 |
|:--|:--|
| 认证 | Elysia **自己签发并验证 JWT**，Java 侧不参与 |
| 请求签名 | **不做**（理由见 [miniprogram-security.md](miniprogram-security.md)） |
| 接口前缀 | **Elysia 自己的分组前缀** `/api/auth`、`/api/course`…，**与用户端故意不同**（见 §2.3，两者逐项对照） |
| 微信能力 | 登录与手机号账号在 BFF；支付商户验签、预下单和回调流转在 Java `tj-pay` |

> Java 侧也保留了一份小程序登录/支付实现（`tj-auth`、`tj-pay`），
> 那是**为学习保留的参考实现**，小程序端实际不用它。

## 四、改代码前值得知道的约定

1. **三层样式分工**：全局 token → 页面级 → 组件级，加载顺序不能改（详见 SKILL.md）；
2. **自绘导航栏**：`navigationStyle: 'custom'` 需要 `@uni-ku/root` 提供自定义根组件；
   状态栏高度**用纯 CSS 的 `env(safe-area-inset-top)`**（见 `components/NavBar.vue`），
   ⚠️ **不要**改成 `uni.getSystemInfoSync().statusBarHeight` —— 那个字段在 H5 与部分基础库下
   是 0/undefined，拼出来是 `44px` 甚至 **`NaNpx`**，标题会被系统状态栏压住或整条栏塌掉；
   而且一旦改回 JS 计算，导航栏与它下面的占位块就必须"两个地方算同一个高度"，
   差 1px 就会把正文压掉一条缝。纯 CSS 同时解决这两件事（**这条曾经就是这样错的，别再改回去**）；
3. **`rpx` 与 `rem` 的基准**：本项目按 uni-app 的 `rpx` 体系，改基准会导致全站尺寸漂移；
4. **不要手写 `pages` 数组**，用 `definePage` 宏在页面里配置（见 `uni-helper-getting-started.md` 坑 4）；
5. **`uno.config.ts` 必须有 presets**，空的 `defineConfig({})` 什么都不给（坑 5）。
