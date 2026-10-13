import { defineUniPages } from '@uni-helper/vite-plugin-uni-pages'

export default defineUniPages({
  pages: [],
  globalStyle: {
    backgroundColor: '@bgColor',
    backgroundColorBottom: '@bgColorBottom',
    backgroundColorTop: '@bgColorTop',
    backgroundTextStyle: '@bgTxtStyle',
    // ⚠️ 本项目用的是**自绘导航栏**（`navigationStyle: 'custom'`，见下），
    //    所以这三项对小程序端不起作用，只对 H5 / App 端有兜底意义。
    //    页面里真正看到的导航栏是 `src/components/NavBar.vue` ——
    //    改标题要改调用处的 `title` 属性，改这里没用。
    navigationBarBackgroundColor: '#ffffff',
    navigationBarTextStyle: '@navTxtStyle',
    navigationBarTitleText: '天机学堂',
    navigationStyle: 'custom',
  },

  /**
   * ⚠️ 这里**不要**手写 `pages` 数组 —— 页面路由由 `vite-plugin-uni-pages`
   * 按 `src/pages/**` 的文件结构自动生成（这是本项目采用文件式路由的前提）。
   * 手写会与自动收集的结果冲突。
   *
   * 页面级配置（如 `enablePullDownRefresh`）写在**页面文件内部**的 `definePage` 宏里，
   * 例如 `src/pages/course/list.vue` —— 那样配置跟着页面走，不会散落两处。
   */

  /**
   * 底部标签栏。
   *
   * ⚠️ 两个硬性约束（改配置时会撞上，先写在这里）：
   *   1. `iconPath` **必须是本地图片**，不支持字体图标/SVG/网络图 ——
   *      所以图标是脚本画的 PNG，见 `scripts/gen-tabbar-icons.py`
   *      （改主题色时改脚本里的色值重跑，不要手工改 PNG）；
   *   2. tabBar 的每个 `pagePath` **必须同时出现在 `pages` 里**，
   *      否则小程序启动会直接白屏报错 —— 页面文件放在 `src/pages/<name>/index.vue`，
   *      uni-pages 插件会自动收集成 `pages/<name>/index`。
   */
  tabBar: {
    color: '#999999', // --color-text-3
    selectedColor: '#2080f7', // --color-main
    backgroundColor: '#ffffff',
    borderStyle: 'black',
    list: [
      {
        pagePath: 'pages/index',
        text: '首页',
        iconPath: 'static/tabbar/home.png',
        selectedIconPath: 'static/tabbar/home-active.png',
      },
      {
        pagePath: 'pages/my/index',
        text: '我的',
        iconPath: 'static/tabbar/user.png',
        selectedIconPath: 'static/tabbar/user-active.png',
      },
    ],
  },

  subPackages: [],
})
