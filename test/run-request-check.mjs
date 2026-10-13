import { dirname, resolve } from 'node:path'
import process from 'node:process'
/**
 * 前端请求层集成检查的**运行器**（纯 Node + 项目自带的 vite，零新依赖）。
 *
 * <h3>为什么需要它（而不是用 vitest）</h3>
 * 本项目的 `vitest`（4.1.11）与锁定的 `vite`（5.2.8）**不兼容**：
 * vitest 4 的模块运行器要 `vite/module-runner`，那是 Vite 6+ 才有的子路径，
 * 在 Vite 5 上直接报 `ERR_PACKAGE_PATH_NOT_EXPORTED`（实测，见下方"怎么发现的"）。
 * 而 `test/index.test.ts` 那条 automator 链路要连微信开发者工具，本机跑不了。
 * 所以这里用 vite 自己的 **SSR 模块加载器**（`ssrLoadModule`）：
 * 它能就地编译 TS、解析 `@/` 别名，正是各类 TS 测试运行器的底层机制。
 *
 * 怎么发现的：`node_modules\.bin\vitest.cmd run --environment=node <spec>` →
 * `Error [ERR_PACKAGE_PATH_NOT_EXPORTED]: Package subpath './module-runner' is not defined
 * by "exports" in ...\vite\package.json`。这是**既有**问题（与本次改动无关），
 * 但会挡住所有前端单测，值得单独记一笔。
 *
 * <h3>用法</h3>
 * ```
 * node test/run-request-check.mjs                     # 默认打 http://127.0.0.1:8080
 * $env:TEST_API_HOST='http://127.0.0.1:8081'; node test/run-request-check.mjs
 * ```
 * ⚠️ 需要服务端已启动，并且**按 test/request-refresh.check.ts 头部说明配置**
 * （假微信入口 + 调小的限流阈值），否则检查会明确告诉你缺什么。
 */
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const here = dirname(fileURLToPath(import.meta.url))
const projectRoot = resolve(here, '..')
const apiHost = process.env.TEST_API_HOST ?? 'http://127.0.0.1:8080'

/**
 * `configFile: false` 是刻意的：项目根上的 `vite.config.ts` 会拉起一整套
 * uni-app 插件（UniPages/UniManifest/UnoCSS…），它们要求 uni 的编译上下文，
 * 在一个只跑 Node 脚本的场景里没有意义，还会因为缺少环境变量而报错。
 * 这里只需要两样东西：`@/` 别名、以及把 `VITE_API_HOST` 注入成被检查的目标地址。
 *
 * ⚠️ 用 `main()` 而不是顶层 await：本项目的 eslint 规则禁止顶层 await
 * （`antfu/no-top-level-await`）—— 顶层 await 会让"模块加载失败"与
 * "脚本逻辑失败"混在一起，退出码也难以区分。
 */
async function main() {
  const server = await createServer({
    configFile: false,
    root: projectRoot,
    logLevel: 'warn',
    appType: 'custom',
    server: { middlewareMode: true },
    resolve: {
      alias: { '@': resolve(projectRoot, 'src') },
    },
    define: {
      'import.meta.env.VITE_API_HOST': JSON.stringify(apiHost),
    },
  })

  try {
    console.warn(`[run-request-check] 目标服务端：${apiHost}`)
    const mod = await server.ssrLoadModule('/test/request-refresh.check.ts')
    const failures = await mod.run()
    await server.close()
    process.exitCode = failures === 0 ? 0 : 1
  }
  catch (e) {
    await server.close()

    console.error(`[run-request-check] 检查脚本异常：${e?.stack ?? e}`)
    process.exitCode = 1
  }
}

main()
