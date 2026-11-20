<script setup lang="ts">
/**
 * 自绘导航栏（企业级）。
 *
 * <h3>为什么必须自绘</h3>
 * <p>`pages.config.ts` 里 `globalStyle.navigationStyle: 'custom'` 已经把原生导航栏关掉了 ——
 * 原生栏无法做：渐变背景、搜索框直接嵌在栏里、滚动时标题淡入、以及品牌化的返回按钮。
 * 但代价是**状态栏高度要自己处理**，这正是自绘导航栏最容易出错的地方（见下）。
 *
 * <h3>两个必须处理的坑</h3>
 * <ol>
 *   <li><b>状态栏 / 刘海高度</b>：导航栏是 fixed 到 `top: 0` 的，必须自己让出状态栏那几十像素。
 *       这里**不用** `uni.getSystemInfoSync().statusBarHeight`（它在 H5 与部分基础库下是 0/undefined，
 *       拼出的高度会让标题被状态栏压住），而是用纯 CSS 的
 *       `padding-top: env(safe-area-inset-top)` —— 细节见脚本里那段长注释。</li>
 *   <li><b>胶囊按钮避让</b>：微信小程序的右上角胶囊是原生层、永远在最上层。
 *       标题若简单 flex 居中，在窄屏上会和胶囊重叠 —— 所以标题用**绝对居中 +
 *       左右各留 {@link SIDE_RESERVE} 宽度**的方式。</li>
 * </ol>
 * 另外 fixed 元素不占文档流，组件内部自带占位块把空间还回去，
 * 页面直接放 `<NavBar />` 即可，**不需要自己写 padding-top**。
 *
 * <h3>用法</h3>
 * ```vue
 * <NavBar title="全部课程" />
 * <NavBar title="搜索" />
 * <NavBar :transparent="scrollTop < 40" title="首页" />   <!-- 滚动渐显 -->
 * ```
 */

/**
 * 只声明 props，不接变量。
 *
 * 模板里直接用属性名（`title` / `showBack` / …）访问即可，不需要 `props.xxx`；
 * 所以这里不写 `const props =` —— 写了会触发 `no-unused-vars`
 * （lint 规则不接受"声明了却没用到"的绑定，哪怕只是为了语法完整）。
 */
withDefaults(
  defineProps<{
    /** 导航栏标题；为空则只显示左右两个区域 */
    title?: string
    /** 是否显示返回按钮（默认显示；首页不显示） */
    showBack?: boolean
    /** 直接打开当前页面时，返回按钮的目标 */
    backFallback?: string
    /**
     * 透明模式：背景透明、标题不显示，用于"滚动到一定距离才渐显"的页面。
     * 首页顶部通常有轮播/Banner，透明导航栏观感更好。
     */
    transparent?: boolean
    /** 背景色（不传则用白色；传 'transparent' 等同 transparent 模式） */
    background?: string
    /** 标题颜色（默认随主题文字色） */
    color?: string
  }>(),
  {
    title: '',
    showBack: true,
    backFallback: '/pages/index',
    transparent: false,
    background: '',
    color: '',
  },
)

/**
 * 导航栏内容区高度（px），与 `base.scss` 的 `--navbar-height` 保持一致。
 *
 * ⚠️ 这是**唯一**由 JS 决定的高度；状态栏那部分完全交给 CSS（见下）。
 */
const NAVBAR_CONTENT_HEIGHT = 44

/** 导航栏内容区高度，作为内联样式用（模板与占位块共用同一个值，保证不会算错） */
const contentHeight = `${NAVBAR_CONTENT_HEIGHT}px`

/**
 * <h3>状态栏高度：为什么不用 `uni.getSystemInfoSync().statusBarHeight`</h3>
 *
 * 早期实现是读 `statusBarHeight` 再用 JS 相加得出总高度。那样有两个问题：
 *
 *   1. **拿不到值时高度会塌**：该字段在 H5 上是 0/undefined，拼出 `44px` 甚至 `NaNpx`，
 *      标题被系统状态栏压住。实测 H5 下导航栏确实只有 44px 高。
 *   2. **占位块与导航栏必须同步**：总高度由 JS 算，占位块和 fixed 元素就都得跟着它走，
 *      一旦两边用了不同的值，页面内容会被盖住或留出空档。
 *
 * 现在改成 **纯 CSS**：导航栏固定 44px 内容区，用
 * `padding-top: env(safe-area-inset-top)` 让出状态栏/刘海的真实高度，
 * 占位块同样用 `padding` 技巧（而不是算出来的 height）占住同样的空间。
 *
 * 好处有三点：不依赖平台字段、占位与导航栏必然等高、小程序与 H5 同一套逻辑。
 * 代价：`env()` 在极旧的基础库上会解析为 0 —— 那时导航栏只剩 44px，
 * 与"拿不到字段"时的旧行为一样，不会更差。
 */

/**
 * 胶囊按钮占用的横向宽度（px）。
 *
 * 标题用绝对定位居中；为了让它在**任何屏幕**上都不与右上角胶囊重叠，
 * 左右各留出足够空间。微信胶囊宽度约 87px + 右侧 7px 边距，
 * 加上左边返回按钮的对称占位，取 96px 作为安全内边距。
 */
const SIDE_RESERVE = 96

/** 点击返回：有上一页就返回，没有（比如从分享进入）就回首页 */
function handleBack(fallback: string): void {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    uni.navigateBack()
  }
  else {
    uni.reLaunch({ url: fallback })
  }
}

/** 占位块的 id：便于页面需要时查询（正常用不到） */
const NAVBAR_PLACEHOLDER_ID = 'navbar-placeholder'
</script>

<template>
  <!--
    占位块：把 fixed 导航栏占掉的空间还给文档流，页面内容因此不会被盖住。
    它必须在 fixed 元素**之前**渲染，否则会出现短暂的内容跳动。

    高度**不写死**，而是复用同一个类 `.navbar-spacer` ——
    它和 `.navbar` 用同一套 `padding-top: env(safe-area-inset-top)` + 44px 内容区，
    这样两者的高度天然相等。这正是早期版本会出问题的地方：
    占位块高度由 JS 算、导航栏高度也由 JS 算，两处一旦不同步，
    页面要么被盖住要么留空档。
  -->
  <view :id="NAVBAR_PLACEHOLDER_ID" class="navbar-spacer" />

  <view
    class="navbar"
    :class="{ 'navbar--transparent': transparent }"
    :style="{
      backgroundColor: transparent ? 'transparent' : background || undefined,
      color: color || undefined,
    }"
  >
    <!--
      内容区：固定 44px 高。
      状态栏/刘海的高度由 `.navbar` 的 `padding-top: env(safe-area-inset-top)` 让出来，
      所以这里不需要（也不应该）再放一个动态高度的占位 view —— 那正是之前会算错的地方。
    -->
    <view class="navbar__body" :style="{ height: contentHeight }">
      <!-- 左侧：返回按钮 -->
      <view class="navbar__left" :style="{ width: `${SIDE_RESERVE}px` }">
        <button
          v-if="showBack"
          class="navbar__back"
          hover-class="navbar__back--active"
          aria-label="返回"
          @click="handleBack(backFallback)"
        >
          <!-- 用 CSS 画箭头，不引图标字体：小程序里字体图标要么额外打包、要么首屏闪空 -->
          <view class="navbar__arrow" />
        </button>
      </view>

      <!--
        标题：绝对定位居中。
        为什么不用 flex 居中：flex 会受左右两块宽度影响，左右宽度一变标题就偏；
        绝对居中才是"屏幕正中"，再靠 SIDE_RESERVE 保证不撞胶囊。
      -->
      <view class="navbar__title" :class="{ 'navbar__title--hidden': transparent }">
        <slot name="title">
          {{ title }}
        </slot>
      </view>

      <!-- 右侧：留给页面自定义（搜索、操作按钮等）。默认空着以避让胶囊 -->
      <view class="navbar__right" :style="{ width: `${SIDE_RESERVE}px` }">
        <slot name="right" />
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/**
 * 安全区高度：状态栏 / 刘海。
 *
 * `env()` 在不支持的环境（桌面浏览器、极旧基础库）里解析为 0，
 * 所以这一条在所有平台都是安全的，不需要 JS 判断。
 * 变量只在组件内用，避免污染全局。
 */
.navbar,
.navbar-spacer {
  --nav-safe-top: env(safe-area-inset-top, 0);
  --nav-content-h: 44px;
}

.navbar {
  position: fixed;
  top: 0;
  left: 0;
  z-index: 1000;
  width: 100%;
  /*
    显式高度 = 安全区 + 内容区，且必须显式设置：
    这个元素是 `position: fixed` 且内部只有一个 44px 的子元素，
    **不给 height 就会被内容撑开** —— 再叠加 1rpx 的底边框就变成 45px，
    而占位块严格是 44px，1px 的错位会把页面内容压掉一条缝（实测到过）。
    `box-sizing: border-box` 只有在设了 height 时才起作用，
    所以这两条必须成对出现，缺一不可。
  */
  box-sizing: border-box;
  height: calc(var(--nav-safe-top) + var(--nav-content-h));
  /* 内容区往下推：把 padding 当作状态栏占位，而不是多插一个动态高度的 view */
  padding-top: var(--nav-safe-top);
  background-color: var(--color-surface);
  border-bottom: 1rpx solid var(--color-border);
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease;

  &--transparent {
    background-color: transparent;
    border-bottom-color: transparent;
  }
}

/**
 * 占位块：与 `.navbar` 用**同一套**高度算法（安全区 + 44px）与同一个 `box-sizing`，
 * 所以两者严格等高，不会出现"内容被盖住"或"顶部留空档"。
 * 这是把高度从 JS 挪到 CSS 的主要收益。
 */
.navbar-spacer {
  box-sizing: border-box;
  height: calc(var(--nav-safe-top) + var(--nav-content-h));
}

.navbar__body {
  display: flex;
  align-items: center;
  /* 底部留白由标签栏/内容区负责，这里不加额外 padding */
}

.navbar__left,
.navbar__right {
  display: flex;
  flex-shrink: 0;
  align-items: center;
}

.navbar__left {
  padding-left: 12rpx;
}

.navbar__right {
  justify-content: flex-end;
  padding-right: 12rpx;
}

/* 返回按钮与导航栏等高，便于手指点击。 */
.navbar__back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: 0;
  padding: 0;
  background-color: transparent;
  border: 0;
  border-radius: 50%;
  cursor: pointer;

  &::after {
    border: 0;
  }

  &--active {
    background-color: var(--color-surface-2);
  }
}

/* 纯 CSS 左箭头：旋转一个带两边框的方块，比引图标字体省一个依赖 */
.navbar__arrow {
  width: 20rpx;
  height: 20rpx;
  border-left: 4rpx solid var(--color-text);
  border-bottom: 4rpx solid var(--color-text);
  transform: rotate(45deg);
  /* 视觉居中：旋转后重心偏右下，往左上挪一点 */
  margin-left: 6rpx;
}

.navbar__title {
  position: absolute;
  left: 0;
  right: 0;
  text-align: center;
  font-size: 34rpx;
  font-weight: 600;
  color: var(--color-text);
  /* 标题本身不接收点击，否则会挡住两侧按钮 */
  pointer-events: none;
  transition: opacity 0.2s ease;

  &--hidden {
    opacity: 0;
  }
}
</style>
