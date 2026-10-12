/**
 * UnoCSS 配置（学生端小程序）。
 *
 * <h3>⚠️ 这个文件修的是一个大坑</h3>
 * 它早前是**空的**（只有 `defineConfig({})`）—— 而 `unocss` 的 `defineConfig`
 * 只是恒等函数，**不会自动注入任何 preset**。后果是：`vite.config.ts` 里
 * 注册了 `UnoCSS()`、`main.ts` 里 `import 'virtual:uno.css'`，看起来链路齐全，
 * 但**任何工具类都生成不出 CSS**（静默失效）。谁哪天在模板里写 `class="fx-ct"`
 * 都会得到一个"样式莫名不生效"的诡异现象，而且不会有任何报错。
 *
 * <h3>当前的用法取舍（重要）</h3>
 * 本项目的页面样式**目前统一写在 `<style lang="scss" scoped>` 里**，
 * 模板中不使用工具类（可以核对：`src/pages/index.vue`、`src/components/NavBar.vue`
 * 的 class 全是语义类名如 `search-entry__box`）。
 * 原因：
 *   1. 小程序端要处理 `rpx` 单位、`image` 默认尺寸、`button` 默认边框这些平台差异，
 *      用 scoped 样式一次说清楚比到处拼工具类更可控；
 *   2. 设计改动集中在样式块里，改版时不用满模板找类名。
 *
 * 所以下面的 `theme` / `shortcuts` 目前是**给后续按需使用准备的基础设施**，
 * 不是当前页面的样式来源。要开始用工具类时，直接从 shortcuts 里取即可。
 *
 * <h3>用工具类时的小程序注意点</h3>
 * - 尺寸必须带单位：写 `w-690rpx` / `p-24rpx`，**不要**写 `p-6`（那是 rem，
 *   小程序的 rem 基准与 H5 不同，会算错）；
 * - 因此本文件的 shortcuts 一律带 `rpx` 单位，直接用就是对的。
 *
 * <h3>其他约定（与门户/后台一致）</h3>
 * - 颜色统一走 CSS 变量（定义在 `src/assets/base.scss`），不写死色值；
 * - 不配 `safelist`：类名都是模板里静态写死的，能静态扫描到；加 safelist
 *   会把无用样式塞进产物，也会让"类名拼错"永远无法被发现。
 */
import { defineConfig, presetWind3, transformerVariantGroup } from 'unocss'

export default defineConfig({
  presets: [presetWind3()],

  transformers: [
    // 支持 `hover:(bg-main text-white)` 这类分组写法
    transformerVariantGroup(),
  ],

  theme: {
    colors: {
      'main': 'var(--color-main)',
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
    ['t-20', 'text-20rpx'],
    ['t-24', 'text-24rpx'],
    ['t-26', 'text-26rpx'],
    ['t-28', 'text-28rpx'],
    ['t-30', 'text-30rpx'],
    ['t-32', 'text-32rpx'],
    ['t-36', 'text-36rpx'],
    ['t-bold', 'font-600'],
    ['t-ellipsis', 'overflow-hidden whitespace-nowrap text-ellipsis'],
    ['t-ellipsis-2', 'line-clamp-2'],

    // ===== 语义组合 =====
    ['card', 'bg-surface rounded-12rpx overflow-hidden'],
    ['card-pad', 'card p-24rpx'],
    /* 主按钮：蓝底白字胶囊 —— "主操作"语义，与门户/后台一致 */
    ['btn-main', 'fx-ct h-80rpx rounded-40rpx bg-main text-white text-30rpx font-600'],
    /* 强调按钮：暖橙，用于"立即报名 / 立即领取"这类转化动作 */
    ['btn-accent', 'fx-ct h-80rpx rounded-40rpx bg-accent text-white text-30rpx font-600'],
    ['tag-main', 'inline-block px-12rpx py-2rpx rounded-6rpx text-20rpx bg-main text-white'],
    ['tag-accent', 'inline-block px-12rpx py-2rpx rounded-6rpx text-20rpx bg-accent text-white'],
    ['tag-soft', 'inline-block px-12rpx py-2rpx rounded-6rpx text-20rpx bg-surface-2 text-ink-3'],
  ],

  preflights: [
    {
      // 保底一条：图片不撑破容器（与 base.scss 的 image 规则一致，双保险）
      getCSS: () => `
        image { max-width: 100%; }
      `,
    },
  ],
})
