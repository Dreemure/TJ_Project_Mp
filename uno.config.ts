import { defineConfig, presetWind3, transformerVariantGroup } from 'unocss'

// 页面布局优先使用静态 UnoCSS 类名。移动端尺寸显式使用 rpx，
// 全局主题变量、基础样式和通用动画在 src/assets/base.scss 中维护。
export default defineConfig({
  presets: [presetWind3()],

  transformers: [
    // 支持 `hover:(bg-main text-white)` 这类分组写法
    transformerVariantGroup(),
  ],

  theme: {
    colors: {
      'main': 'var(--color-main)',
      'main-soft': 'var(--color-main-soft)',
      'hover': 'var(--color-hover)',
      'active': 'var(--color-active)',
      'accent': 'var(--color-accent)',
      'accent-hover': 'var(--color-accent-hover)',

      'success': 'var(--color-success)',
      'warning': 'var(--color-warning)',
      'danger': 'var(--color-error)',

      /* 背景层级 */
      'bg': 'var(--color-bg)',
      'surface': 'var(--color-surface)',
      'surface-2': 'var(--color-surface-2)',
      'border': 'var(--color-border)',

      /* 文字层级：text-ink / ink-2 / ink-3 / ink-4 */
      'ink': 'var(--color-text)',
      'ink-2': 'var(--color-text-2)',
      'ink-3': 'var(--color-text-3)',
      'ink-4': 'var(--color-text-4)',
    },
  },

  shortcuts: [
    // ===== 布局（小程序的 flex 写法与 H5 一致）=====
    ['fx', 'flex'],
    ['fx-col', 'flex flex-col'],
    ['fx-ct', 'flex justify-center items-center'],
    ['fx-between', 'flex justify-between items-center'],
    ['fx-around', 'flex justify-around items-center'],
    ['fx-1', 'flex-1'],

    // ===== 文字 =====
    [/^t-(\d+)$/, ([, size]) => `text-${size}rpx`],
    ['t-bold', 'font-600'],
    ['t-ellipsis', 'overflow-hidden whitespace-nowrap text-ellipsis'],
    ['t-ellipsis-2', 'line-clamp-2'],

    // ===== 语义组合 =====
    ['card', 'bg-surface rounded-[var(--radius)] overflow-hidden'],
    ['card-pad', 'card p-24rpx'],
    ['btn-main', 'fx-ct h-80rpx rounded-40rpx bg-main text-white text-30rpx font-600'],
    /* 强调按钮：暖橙，用于"立即报名 / 立即领取"这类转化动作 */
    ['btn-accent', 'fx-ct h-80rpx rounded-40rpx bg-accent text-white text-30rpx font-600'],
    ['tag-main', 'inline-block px-12rpx py-2rpx rounded-6rpx text-20rpx bg-main text-white'],
    ['tag-accent', 'inline-block px-12rpx py-2rpx rounded-6rpx text-20rpx bg-accent text-white'],
    ['tag-soft', 'inline-block px-12rpx py-2rpx rounded-6rpx text-20rpx bg-surface-2 text-ink-3'],
  ],

})
