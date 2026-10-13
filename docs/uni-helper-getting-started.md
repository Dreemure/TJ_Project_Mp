# uni-helper 是怎么跑起来的（以及踩过的坑）

> 面向"拿到这个仓库想把它跑起来"的人。**按顺序照做即可**，最后一节是排错。
>
> 本文只讲**怎么让它跑起来**，不讲业务代码。业务与目录见 `project-structure.md`。

## 一、这套工程由哪些东西组成（先搞清楚再动手）

小程序端不是"一个 uni-app 项目"，而是 **uni-app + 一整套 uni-helper 插件 + Vite 5** 的组合：

| 角色 | 具体是什么 | 作用 |
|:--|:--|:--|
| 运行时框架 | `@dcloudio/uni-app` 3.0.0-5000720260410001 | 跨端运行时（本项目目标端是**微信小程序**，同时装着其它端的包是 uni-app 的默认行为） |
| 构建 | `vite` 5.2.8 + `@dcloudio/vite-plugin-uni` | uni-app 的 Vite 插件 |
| **CLI 包装层** | **`@uni-helper/unh`** | **本项目所有脚本都走它**（`dev`/`build`/`about`）。它是一层包装，会**顺带做依赖检查**，这一点后面是坑 |
| 文件路由 | `@uni-helper/vite-plugin-uni-pages` | 由 `pages.config.ts` + 目录结构生成 `pages.json`，**不需要手写 pages 数组** |
| 布局 | `vite-plugin-uni-layouts` | 页面套布局 |
| 清单 | `vite-plugin-uni-manifest` | 由 `manifest.config.ts` 生成 `manifest.json` |
| 组件自动引入 | `vite-plugin-uni-components` + `uViewProResolver` | uview-pro 组件免 import |
| 自定义根组件 | `@uni-ku/root` | 自绘导航栏需要它（`navigationStyle: 'custom'` 场景） |
| 样式 | `unocss` + `scss`(sass) | 原子类 + 预处理器 |
| 状态 | `pinia` 2.2.4 + `pinia-plugin-persistedstate` | |
| 请求 | `@uni-helper/uni-network`、`fast-querystring`、`statuses-es`、`lodash.merge` | **后三个是 uni-network 的运行时依赖**，见下面的坑 2 |
| UI | `uview-pro` | 唯一的 UI 库（**没有 PrimeVue / GSAP**，那两个是用户端的） |

## 二、跑起来（三步）

```powershell
# 0) 前置：Node 与 pnpm
node -v        # 本项目在 Node 25.x 上验证过
pnpm -v

# 1) 装依赖（在 TJ_Project_Mp 目录下）
pnpm install

# 2) 起开发服务器
pnpm dev       # 等价于 unh dev；H5 端默认 http://localhost:5173

# 3) 或者构建
pnpm build     # 等价于 unh build
```

构建微信小程序并导入微信开发者工具：

```powershell
# 直调 uni CLI（绕开 unh，见坑 1 的说明）
node_modules\.bin\uni.cmd build -p mp-weixin
# 产物在 dist/build/mp-weixin
```

然后用**微信开发者工具**打开 `dist/build/mp-weixin` 目录。
⚠️ 模拟器需要**已登录**的开发者工具，否则编译会报 `errcode=41001 需要重新登录`。
本仓库的 `appid` 是占位的 `touristappid`，真机预览需要换成你自己的 appid。

## 三、踩过的坑（这部分比上面更重要）

### 坑 1：`pnpm dev` / `pnpm install` 被**供应链信任策略**拦截

现象：

```
ERR_PNPM_TRUST_DOWNGRADE  Cannot downgrade trust level of ...
  @vitejs/plugin-legacy@5.3.2, chokidar@4.0.3, semver@6.3.1
```

原因：`pnpm-workspace.yaml` 里开了 `trustPolicy: no-downgrade`（这是好的默认值），
但这几个包在 registry 上的信任元数据与本地锁文件冲突。
`pnpm clean --lockfile` **无效**（信任元数据在 registry 侧，不在锁文件里），
`pnpm install --force` 也无效。

**修法**：在 `pnpm-workspace.yaml` 里对这几个包**显式豁免**（本项目已写入，正常不需要你再改）：

```yaml
trustPolicy: no-downgrade
trustPolicyExclude:
  - '@vitejs/plugin-legacy'
  - chokidar
  - semver
```

> 为什么用豁免而不是关掉整个策略：关掉 `no-downgrade` 会让**所有**依赖失去这层保护，
> 而豁免只针对这三个已确认的包。安全策略的范围要尽量小。

### 坑 2：`unh` 包装层会触发 install，可能再撞上坑 1

`pnpm dev` 走的是 `unh dev`，而 `unh` 在启动前会做**依赖状态检查**，
必要时自动触发 `pnpm install` —— 于是又可能撞上坑 1。

**绕法**：直接调底层 CLI，不经过 `unh`：

```powershell
node_modules\.bin\uni.cmd build -p mp-weixin
node_modules\.bin\uni.cmd build -p h5
```

这也是本项目验证构建时的标准做法。**注意不要用 `pnpm uni ...`**（那是另一条路径）。

### 坑 3：`@uni-helper/uni-network` 的依赖在 pnpm 严格结构下**不会提升**

现象：构建直接失败，报 Rollup 解析不到模块：

```
[vite]: Rollup failed to resolve import "statuses-es" from ".../@uni-helper/uni-network/dist/..."
```

原因：pnpm 用**严格的 node_modules 结构**（不提升幽灵依赖），
而 `uni-network` 的三个运行时依赖（`statuses-es`、`fast-querystring`、`lodash.merge`）
没有被提升到顶层，Rollup 从顶层解析就找不到。
`require.resolve('statuses-es')` 会明确报 `MODULE_NOT_FOUND`，但它在 `.pnpm/` 里其实存在 ——
**这类"文件在、但解析不到"最难查**。

**修法**（本项目已写入 `package.json`）：把这三个**声明为本项目的直接依赖**，
让它们被链接到顶层：

```json
"fast-querystring": "^1.1.2",
"lodash.merge": "^4.6.2",
"statuses-es": "^2.0.6"
```

> 为什么不是"配 alias 或让 Rollup 忽略"：那是在绕开问题而不是解决它。
> 声明为直接依赖既符合 pnpm 的模型，也让"这个包确实被我们用到了"变得显式。

### 坑 4：`pages.config.ts` 里**不要**手写 `pages` 数组

本项目用 `vite-plugin-uni-pages` 做**文件路由**：页面路径由 `src/pages/**` 的目录结构生成。
如果在 `pages.config.ts` 里再手写一份 `pages` 数组，两者会冲突（表现为页面进不去、或路由表被覆盖）。

需要给某个页面单独配置（比如开启下拉刷新）时，**在页面文件里用 `definePage` 宏**：

```vue
<script setup lang="ts">
definePage({
  style: { enablePullDownRefresh: true, backgroundColorContent: '#f5f6f8' },
})
</script>
```

### 坑 5：`uno.config.ts` 写空等于没有原子类

`defineConfig` 是**恒等函数**（返回入参本身），所以一个空的 `defineConfig({})`
不会带来任何预设 —— 页面里的 `flex`、`p-4` 这类类名**全部失效**，而且不报错。

正确写法必须显式引入 preset（本项目已配好，改的时候别删掉 `presets`）。

### 坑 6：H5 生产构建用的是 **hash 路由**

构建产物里路由形如 `/#/pages/xxx`，而 `pnpm dev` 的开发服务器用的是 history 模式。
用 Playwright 之类做 H5 验证时，URL 要按 **hash 形式**写，否则会 404。

### 坑 7：PowerShell 5.1 相关（本机没有 `pwsh`）

| 坑 | 现象 | 绕法 |
|:--|:--|:--|
| 含中文的 `.ps1` | 解析乱码/报错 | 存为**带 UTF-8 BOM** |
| `.NET` 的当前目录 ≠ PowerShell 的当前目录 | `[System.IO.File]::ReadAllText(".\x")` 找不到文件 | 先 `(Get-Item ".\x").FullName` 拿绝对路径 |
| `</dev/null` 重定向 | `RedirectionNotSupported` | 用 `cmd /c "echo \| ..."` |
| `git diff > file` | 写出 UTF-16 | 用 `git --no-pager diff --output=<file>` |

## 四、验证命令（改完代码请跑这些）

```powershell
pnpm run type-check    # vue-tsc --noEmit
pnpm run lint          # eslint .
node_modules\.bin\uni.cmd build -p mp-weixin   # 必须过
node_modules\.bin\uni.cmd build -p h5          # 必须过
```

> ⚠️ **只跑 lint 是不够的**。管理端出现过"`check` 全绿但运行时崩"的情况
> （模板里的类型错误 oxlint 查不出来，只有 `vue-tsc` 能抓）。
> 小程序端同理：`type-check` 与 `lint` 都要跑。

## 五、排错速查

| 症状 | 先查 |
|:--|:--|
| 构建报"Rollup failed to resolve import" | 坑 3（依赖没提升） |
| `pnpm install` 报 `ERR_PNPM_TRUST_DOWNGRADE` | 坑 1（豁免那三个包） |
| `pnpm dev` 起来后页面路由 404 | 坑 4（pages.config 别手写 pages） |
| 页面里原子类不生效 | 坑 5（uno.config 必须有 presets） |
| 微信开发者工具报 41001 | 开发者工具未登录 |
| 真机白屏 / 请求失败 | 小程序只允许 **HTTPS + 已备案域名**；本地调试需在开发者工具里勾"不校验合法域名" |
| H5 验证脚本 404 | 坑 6（生产构建是 hash 路由） |
