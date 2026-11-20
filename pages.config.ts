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

  // 微信原生标签栏使用本地 PNG，路径由 uni-pages 收集。
  tabBar: {
    color: '#77777a',
    selectedColor: '#b94735',
    backgroundColor: '#ffffff',
    borderStyle: 'black',
    list: [
      {
        pagePath: 'pages/index',
        text: '首页',
        iconPath: 'static/tabbar/home.png',
        selectedIconPath: 'static/tabbar/home-selected.png',
      },
      {
        pagePath: 'pages/category/index',
        text: '分类',
        iconPath: 'static/tabbar/category.png',
        selectedIconPath: 'static/tabbar/category-selected.png',
      },
      {
        pagePath: 'pages/cart/index',
        text: '购物车',
        iconPath: 'static/tabbar/cart.png',
        selectedIconPath: 'static/tabbar/cart-selected.png',
      },
      {
        pagePath: 'pages/my/index',
        text: '我的',
        iconPath: 'static/tabbar/user.png',
        selectedIconPath: 'static/tabbar/user-selected.png',
      },
    ],
  },

  subPackages: [],
})
