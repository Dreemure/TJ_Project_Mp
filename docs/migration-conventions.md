# 小程序迁移规范（TJ_Project_Protal → TJ_Project_Mp）

本文件是把**用户端 H5（`TJ_Project_Protal`）的功能"减法"移植到小程序（uni-app）时必须遵守的约定**。
`TJ_Project_Protal` 已完成且接口层已按后端 DTO 逐条对齐，本项目的原则是：

> **只减少功能，不增加功能。** 页面能少不能多；接口能复用不重写；文案、交互、字段口径与用户端保持一致。

---

## 1. 技术栈

| 维度     | 本项目做法                                                                     |
| :------- | :----------------------------------------------------------------------------- |
| 框架     | uni-app（Vue 3 + `<script setup lang="ts">`），构建工具 `@uni-helper/unh`       |
| UI       | **uview-pro**（按需自动引入，模板里直接写 `<u-button>` / `<u-cell-item>` 等）   |
| 长列表   | **z-paging**（`<z-paging>` 组件，下拉刷新 + 触底加载，替代 H5 端的分页）        |
| 路由     | `@uni-helper/vite-plugin-uni-pages`：**文件即页面**（`src/pages/**`）           |
| 状态     | pinia（`src/stores/*.ts`），持久化用 uni 同步存储适配器                         |
| 请求     | `@/utils/request`（uni-network 封装），接口层 `@/api/*.ts` **直接从用户端复用** |
| 样式     | UnoCSS 原子类 + `uno.config.ts` shortcuts（类名与用户端一致）+ uview-pro 主题   |
| 日期金额 | `@/utils/tool`（与用户端同一份实现）                                            |

---

## 2. 小程序与 H5 的**平台差异**（必须知道，否则会写出跑不起来的代码）

| 能力         | H5（用户端）                     | 小程序（本项目）                                                    |
| :----------- | :------------------------------- | :------------------------------------------------------------------ |
| DOM          | `document` / `window` 随便用     | **不存在**。禁止 `document.*` / `window.*` / `localStorage`         |
| 本地存储     | `sessionStorage` / `localStorage` | `uni.getStorageSync` / `uni.setStorageSync`（**同步**那对）          |
| 路由         | `vue-router` 的 `router.push`    | `uni.navigateTo` / `uni.switchTab` / `uni.navigateBack`             |
| 提示         | PrimeVue Toast                   | `uni.showToast({ title, icon: 'none' })` / `uni.showModal`          |
| 标签         | `div` / `span` / `img`           | `view` / `text` / `image`（**必须**用小程序标签）                   |
| 滚动         | 原生滚动                         | `scroll-view` 或 z-paging；页面级滚动交给页面本身                   |
| 计算尺寸     | `getBoundingClientRect`          | `uni.createSelectorQuery()`                                          |
| 事件绑定     | `@click`                         | `@click` / `@tap`（uni-app 里 `@click` 可用，等价于 tap）           |
| 页面栈深度   | 无限制                           | 最多 10 层；`navigateTo` 不能跳 tab 页（要用 `switchTab`）           |
| 包体积       | 无限制                           | 主包 ≤ 2MB；二级页面放分包 `subPackages`                            |

**因此本项目明确不做（属于平台限制，不是"少写"）**：

- SEO / canonical / `usePageSeo`（小程序没有 URL 与搜索引擎收录）；
- 国际化（用户端有 vue-i18n；小程序端只做中文，减少一套语言包）；
- 微信支付：后端 `getPayUrl` 返回的是 H5/PC 支付地址，小程序内无法直接完成支付
  （需要微信商户号 + `uni.requestPayment`）。订单页只展示状态，支付入口**不做**；
- 视频播放：用户端用腾讯云 TCPlayer（CDN 脚本 + `window` 全局），小程序里不可用；
  学习页降级为「目录 + 笔记 + 练习」，视频区提示用 H5 端学习。

---

## 3. 页面结构（文件即页面）

```
src/pages/<模块>/index.vue      → 主包页面
src/pages/<模块>/<子页>.vue     → 同模块的二级页面（也放主包，除非超过 2MB 才分包）
src/components/**               → 跨页面复用组件（课程卡片、空状态等）
```

每个页面**必须**声明页面级配置（uni-pages 会把它写进 `src/pages.json`）：

```vue
<script setup lang="ts">
definePage({
  style: {
    navigationBarTitleText: '课程详情',
  },
})
</script>
```

> `definePage` 是 uni-pages 的编译期宏，**不需要 import**。

页面骨架（小程序标签 + uview-pro）：

```vue
<template>
  <view class="page-wrap">
    <view class="page-card">
      <u-cell-item title="我的课程" :arrow="true" @click="goMyClass" />
      <u-cell-item title="我的订单" :arrow="true" @click="goMyOrder" />
    </view>
    <u-empty v-if="!loading && list.length === 0" text="暂无数据" mode="list" />
  </view>
</template>
```

---

## 4. 接口层（**直接复用用户端的 `@/api/*.ts`，不要重写**）

`src/api/*.ts` 已经从 `TJ_Project_Protal/src/api/` 原样复制过来：
`class.ts` / `classDetails.ts` / `collect.ts` / `evaluation.ts` / `message.ts` / `notes.ts` /
`order.ts` / `prefix.ts` / `subject.ts` / `types.ts` / `user.ts`。

它们全部符合下面的契约，**照用户端的用法写即可**：

```ts
import type { CourseVO } from '@/api/class'
import { getClassList } from '@/api/class'

const list = ref<CourseVO[]>([])
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    const res = await getClassList(id) // 返回值是**整个** { code, msg, data }
    list.value = res?.data ?? []
  }
  catch {
    // 提示已由 request 拦截器统一 toast，页面只保证不崩
    list.value = []
  }
  finally {
    loading.value = false
  }
}
```

要点（与用户端完全一致）：

- 接口返回 `ApiResponse<T>`，取数据用 `.data`；需要"只取 data"时用 `unwrapData`。
- **id 一律当字符串**：`Number(id)` 会把雪花号截断（`1587999779978223618` → `...600`）。
- **金额单位是分**：展示用 `@/utils/tool` 的 `amountConversion`。
- **分页参数是 `pageNo` / `pageSize`**；返回是 `PageDTO<T>`（`{ total, pages, list }`）。
- 后端未启动时所有请求都会失败：每个页面必须有 loading + 空状态 + 安全兜底，**不能白屏**。
- 选填参数为空时**不要传空字符串**（后端按字符串解析会报错），用 `undefined`。

---

## 5. 页面清单（本次实现的**全部**页面，多一个都不加）

主包：

| 路径                          | 用户端对应            | 说明                                   |
| :---------------------------- | :-------------------- | :------------------------------------- |
| `pages/index/index`           | `pages/main/index`    | 首页：搜索入口 + 轮播 + 分类 + 热门课  |
| `pages/classList/index`       | `pages/classList`     | 课程列表（tab 页）                     |
| `pages/classSearch/index`     | `pages/classSearch`   | 搜索                                   |
| `pages/classDetails/index`    | `pages/classDetails`  | 课程详情（简介/目录/评价/加购）        |
| `pages/learning/index`        | `pages/learning`      | 学习页（目录 + 笔记 + 练习）           |
| `pages/ask/index`             | `pages/ask`           | 问答（提问/列表）                      |
| `pages/askDetails/index`      | `pages/ask/askDetails`| 问答详情                               |
| `pages/login/index`           | `pages/login/index`   | 登录（账号密码 + 短信验证码）          |
| `pages/personal/index`        | `pages/personal`      | 个人中心（tab 页）                     |
| `pages/personal/myClass`      | 同名                  | 我的课程                               |
| `pages/personal/myCoupon`     | 同名                  | 我的优惠券                             |
| `pages/personal/myOrder`      | 同名                  | 我的订单                               |
| `pages/personal/myMessage`    | 同名                  | 我的消息                               |
| `pages/personal/mySet`        | 同名                  | 设置（资料/退出登录）                  |

**明确不做**（用户端有、小程序端砍掉，属于"只减少"）：
优惠券中心页、积分与积分榜、我的考试与考试详情、我的收藏、优惠券说明页、
购物车/结算/支付/支付成功四个支付页、课程评价发表、国际化、SEO。

---

## 6. 代码风格（与用户端一致）

- SFC 块顺序：`<script setup lang="ts">` → `<template>` → 可选 `<style lang="scss" scoped>`。
- **显式 import** Vue API：`import { ref, computed, onMounted } from 'vue'`；生命周期用 uni 的
  `import { onLoad, onShow, onReachBottom } from '@dcloudio/uni-app'`。
- 禁止 `any`；禁止 `document` / `window` / `localStorage`。
- 注释用中文，写「为什么」；对外导出的函数写 JSDoc。
- 样式优先 UnoCSS（`fx-sb` / `ft-14` / `text-ellipsis-2` / `card-pad` 等，类名与用户端一致）；
  只有复杂选择器才写 scoped SCSS。
- **不新增 npm 依赖**：只能用 `package.json` 里已有的（uview-pro / z-paging / uni-network / dayjs / qs / pinia 等）。

---

## 7. 自检

```bash
pnpm run type-check      # vue-tsc --noEmit
pnpm run lint            # eslint
pnpm run test            # vitest run（脚本本身就是一次性执行，别再传 --run，否则会进 watch 模式）
pnpm run build h5        # 构建 H5
pnpm run build mp-weixin # 构建微信小程序
```

已知环境限制：DSH 沙箱禁止子进程管道，Vite 启动时会 `exec('net use')` 探测网络盘 → `spawn EPERM`。
**类型检查与 eslint 在沙箱内可用**；构建/真机调试请在正常终端里执行。
