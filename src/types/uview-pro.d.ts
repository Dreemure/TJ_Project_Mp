/**
 * `uview-pro` 的**类型替身**（只用于类型检查，不影响运行时）。
 *
 * 为什么要它：
 *   uview-pro 的类型入口会把**整个组件库源码**（libs 目录与所有组件 .vue 文件）拉进
 *   `vue-tsc` 的项目里，而这些源码里有若干与 uni-app 类型环境不一致的地方
 *   （例如 `document.createElement('textarea').style` 在这个类型环境里被推成了函数类型），
 *   于是类型检查会报 4~9 个**与本项目代码无关**的错误（`skipLibCheck` 对 .vue 与 .ts 源码无效）。
 *
 * 为什么用「环境模块声明」而不是 tsconfig 的 `paths` 映射：
 *   `paths` 会被某些构建链当成别名使用（uni-app 的 vite 插件就会读 tsconfig 的 paths 做 alias），
 *   一旦被当成别名，**构建期**也会解析到这份 .d.ts，直接把包打坏。
 *   而 `declare module 'uview-pro'` 是纯类型层面的声明：TypeScript 对非相对导入
 *   优先采用环境模块声明，运行时（Vite）照常解析 node_modules 里的真包。
 *
 * 代价：`uni.$u` 与组件 props 的类型提示会变弱。因此本项目约定：
 *   不使用 `uni.$u` 的工具函数（手机号校验、金额换算等用 `@/utils/tool` 自己实现）。
 */
declare module 'uview-pro' {
  import type { App } from 'vue'

  /** 安装选项（只声明本项目用到的部分） */
  export interface UViewProOptions {
    /** 主题色覆盖对象，例如 `{ primary: '#2080f7' }` */
    theme?: Record<string, unknown>
    /** 国际化配置（本项目不做多语言，保留字段以兼容库签名） */
    locale?: unknown
  }

  const uViewPro: {
    install: (app: App, options?: UViewProOptions) => void
  }

  export default uViewPro
}
