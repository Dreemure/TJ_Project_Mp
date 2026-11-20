import { createRequire } from 'node:module'
import { fileURLToPath, URL } from 'node:url'

import ComponentPlaceholder from '@binbinji/vite-plugin-component-placeholder'
import Uni from '@uni-helper/plugin-uni'
import Components from '@uni-helper/vite-plugin-uni-components'
import { uViewProResolver } from '@uni-helper/vite-plugin-uni-components/resolvers'
import UniLayouts from '@uni-helper/vite-plugin-uni-layouts'
import UniManifest from '@uni-helper/vite-plugin-uni-manifest'
import UniPages from '@uni-helper/vite-plugin-uni-pages'
import UniPlatform from '@uni-helper/vite-plugin-uni-platform'
import UniRoot from '@uni-ku/root'
import UnoCSS from 'unocss/vite'
import { defineConfig } from 'vite'

const resolveFromQueryString = createRequire(createRequire(import.meta.url).resolve('fast-querystring'))
const apiProxy = { '/api': { target: 'http://127.0.0.1:8080', changeOrigin: true } }

export default defineConfig(({ isPreview }) => ({
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // 小程序产物需要内置该模块，运行时不能从 node_modules 查找。
      'fast-decode-uri-component': resolveFromQueryString.resolve('fast-decode-uri-component'),
    },
  },
  plugins: isPreview
    ? []
    : [
        UnoCSS(),
        // https://uni-helper.js.org/vite-plugin-uni-components
        Components({
          dts: true,
          // ⚠️ 只剩 uViewPro 一个 resolver：`ZPagingResolver()` 原来挂在这里，
          //    但全项目没有一个 `<z-paging>` 标签（已 grep 确认），
          //    留着它只会让 z-paging 这个依赖"看起来还在用"。
          resolvers: [uViewProResolver()],
        }),
        // https://uni-helper.js.org/vite-plugin-uni-pages
        UniPages(),
        // https://uni-helper.js.org/vite-plugin-uni-manifest
        UniManifest(),
        // https://uni-helper.js.org/vite-plugin-uni-platform
        UniPlatform(),
        // https://github.com/uni-ku/root
        UniRoot(),
        // https://github.com/chouchouji/vite-plugin-component-placeholder
        ComponentPlaceholder(),
        // https://uni-helper.js.org/vite-plugin-uni-layouts
        UniLayouts(),
        // https://uni-helper.js.org/plugin-uni
        Uni(),
      ],
  build: {
    target: 'es6',
    cssTarget: 'chrome61',
  },
  optimizeDeps: {
    exclude: [
      'vue-demi',
    ],
  },
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: '@import "uview-pro/theme.scss";',
      },
    },
  },
}))
