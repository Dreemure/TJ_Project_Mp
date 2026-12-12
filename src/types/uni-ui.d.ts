/**
 * uni-ui 的 .vue 组件类型声明。
 *
 * 说明：uni-ui 的 package.json exports 没有导出 types，
 * vue-tsc 解析 `@dcloudio/uni-ui/lib/uni-icons/uni-icons.vue` 时会报 TS7016，
 * 这里只声明 TjIcon 用到的 uni-icons 组件签名。
 */
declare module '@dcloudio/uni-ui/lib/uni-icons/uni-icons.vue' {
  import type { DefineComponent } from 'vue'

  const UniIcons: DefineComponent<{
    type?: string
    size?: number | string
    color?: string
    customPrefix?: string
  }>

  export default UniIcons
}
