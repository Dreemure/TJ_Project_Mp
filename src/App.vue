<script setup lang="ts">
/**
 * 应用根组件。
 *
 * 只做一件事：把 uview-pro 的全局样式挂上（它的组件样式依赖 `index.scss` 里的变量与基础类）。
 * 启动期的逻辑（登录态恢复）不需要在这里做 —— pinia 的 persist 适配器是**同步**的，
 * store 初始化时已经把 token 读进来了（见 `src/stores/user.ts`）。
 */
import { onLaunch } from '@dcloudio/uni-app'

onLaunch(() => {
  // 小程序冷启动钩子：目前无需额外初始化，保留钩子方便后续埋点
})
</script>

<style lang="scss">
@import 'uview-pro/index.scss';
</style>
