/**
 * UnoCSS 配置（与用户端 `TJ_Project_Protal/uno.config.ts` 保持同一套语义色与 shortcuts）。
 *
 * 小程序端的额外约束（决定了这里"能写什么"）：
 *   1. 小程序不支持通配选择器与部分复杂选择器，所以只保留原子类与 shortcut，
 *      不写 `preflights` 里的全局规则（H5 端由 uview-pro 的 `index.scss` 负责 reset）；
 *   2. `px` 不转换成 `rpx`（manifest 的 `transformPx: false`），双端表现一致；
 *   3. 颜色统一走 CSS 变量（定义在 `src/assets/base.scss` 的 `page`/`:root`），
 *      UnoCSS、uview-pro 主题、手写样式共用一份色板。
 */
import { defineConfig, presetWind3, transformerVariantGroup } from 'unocss'

export default defineConfig({
  presets: [presetWind3()],

  transformers: [transformerVariantGroup()],

  theme: {
    colors: {
      'main': 'var(--color-main)',
      'hover': 'var(--color-hover)',
      'active': 'var(--color-active)',
      'success': 'var(--color-success)',
      'warning': 'var(--color-warning)',
      'danger': 'var(--color-error)',
      'danger-soft': 'var(--color-error3)',

      'surface': 'var(--color-background1)',
      'surface-2': 'var(--color-background2)',
      'surface-5': 'var(--color-background5)',

      'ink': 'var(--color-font1)',
      'ink-2': 'var(--color-font2)',
      'ink-3': 'var(--color-font3)',
      'ink-4': 'var(--color-font4)',

      'white': 'var(--color-white)',
      'black': 'var(--color-black)',
    },
  },

  shortcuts: [
    // ===== flex（沿用用户端类名，老项目迁移过来不用改模板）=====
    ['fx', 'flex'],
    ['fx-fd-col', 'flex flex-col'],
    ['fx-sb', 'flex justify-between'],
    ['fx-ct', 'flex justify-center items-center'],
    ['fx-cl-ct', 'flex flex-col justify-center items-center'],
    ['fx-al-ct', 'flex items-center'],
    ['fx-wp', 'flex flex-wrap justify-between'],
    ['fx-1', 'flex-1'],
    ['fx-fd-col-ct', 'flex flex-col items-center'],

    // ===== 定位 / 光标 =====
    ['pt-rt', 'relative'],
    ['pt-at', 'absolute'],

    // ===== 文字 =====
    ['ft-12', 'text-12px'],
    ['ft-14', 'text-14px'],
    ['ft-16', 'text-16px'],
    ['ft-18', 'text-18px'],
    ['ft-20', 'text-20px'],
    ['ft-wt-500', 'font-500'],
    ['ft-wt-600', 'font-600'],
    ['ft-cl-1', 'text-ink'],
    ['ft-cl-2', 'text-ink-2'],
    ['ft-cl-des', 'text-ink-3'],
    ['ft-cl-err', 'text-danger'],
    ['ft-cl-wt', 'text-white'],
    ['ft-cl-main', 'text-main'],
    ['text-ellipsis-1', 'truncate'],
    ['text-ellipsis-2', 'line-clamp-2'],

    // ===== 间距 =====
    ['marg-bt-10', 'mb-10px'],
    ['marg-bt-15', 'mb-15px'],
    ['marg-bt-20', 'mb-20px'],
    ['marg-rt-10', 'mr-10px'],
    ['pd-10', 'p-10px'],
    ['pd-lr-10', 'px-10px'],
    ['pd-tp-10', 'pt-10px'],
    ['pd-bt-10', 'pb-10px'],

    // ===== 常用组合 =====
    ['br-8', 'rounded-8px'],
    ['br-40', 'rounded-40px'],
    ['card', 'bg-white rounded-8px'],
    ['card-pad', 'card p-12px'],
    ['divider-b', 'border-b border-solid border-surface-2'],
    ['page-wrap', 'p-12px bg-surface min-h-screen'],
  ],
})
