import { defineConfig } from 'vitest/config'

/**
 * 单元测试配置。
 *
 * 为什么用 `environment: 'node'` 而不是 `uniapp`：
 *   `vitest-environment-uniapp` 会**起一个 H5 服务**（默认端口 5121）再把用例跑在里面，
 *   只有"组件渲染 / 页面交互"级别的测试才需要它。本项目的单测只覆盖纯函数
 *   （`utils/tool`、`utils/sha3Helper`、api 层的参数拼装等），用 node 环境即可：
 *   - CI 里不用起服务，几秒跑完；
 *   - 不会被"沙箱禁子进程"这类环境问题卡住。
 *
 * 需要跑组件级测试时，单独用 `vitest --environment uniapp` 覆盖即可（`vitest-environment-uniapp`
 * 仍是 devDependency，能力没有被删掉）。
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.{test,spec}.ts', 'src/**/__tests__/*.{test,spec}.ts'],
    exclude: ['node_modules/**', 'dist/**', 'unpackage/**'],
  },
})
