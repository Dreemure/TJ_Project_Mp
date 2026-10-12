import { defineUniPages } from '@uni-helper/vite-plugin-uni-pages'

/**
 * uni-app 页面/全局配置（`vite-plugin-uni-pages` 会把它与 `src/pages/**` 的文件扫描结果合并，
 * 生成 `src/pages.json`）。
 *
 * 与用户端 H5（`TJ_Project_Protal`）的差异 —— 这是小程序平台自带的约定，不是"新增功能"：
 *   - 没有浏览器地址栏/URL，页面切换靠 `uni.navigateTo`，所以没有 SEO / canonical 那套东西；
 *   - 全局用**原生导航栏 + 原生 tabBar**（小程序里自绘 tabBar 会失去原生切页动画与返回栈）；
 *   - 二级页面放分包（见 `subPackages`），减小主包体积。
 */
export default defineUniPages({
  // 主包页面清单由文件系统扫描生成（见 src/pages/**），这里只声明"哪些是 tab 页"
  pages: [
    // tabBar 的三个页面必须在主包里（小程序硬性要求）
  ],
  globalStyle: {
    backgroundColor: '@bgColor',
    backgroundColorBottom: '@bgColorBottom',
    backgroundColorTop: '@bgColorTop',
    backgroundTextStyle: '@bgTxtStyle',
    navigationBarBackgroundColor: '#ff6b00',
    navigationBarTextStyle: 'white',
    navigationBarTitleText: '天机学堂',
  },
  tabBar: {
    color: '#1f2937',
    selectedColor: '#ff6b00',
    backgroundColor: '@tabBgColor',
    borderStyle: '@tabBorderStyle',
    list: [
      { pagePath: 'pages/index/index', text: '首页' },
      { pagePath: 'pages/classList/index', text: '课程' },
      { pagePath: 'pages/personal/index', text: '我的' },
    ],
  },
  subPackages: [],
})
