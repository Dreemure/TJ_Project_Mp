<script setup lang="ts">
/**
 * 空状态（移植自用户端 `TJ_Project_Protal/src/components/Empty.vue`）。
 *
 * 用户端用的是本地插图（`img_empty.png` / `img_empty1.png`），这两张切图没有移植到小程序端，
 * 所以改用 uview-pro 的 `u-empty`（同样是「图标 + 文案」），文案口径与用户端保持一致。
 *
 * 为什么单独包一层而不是每处直接写 `u-empty`：空状态的间距、居中方式只在这里维护一次，
 * 页面里统一写 `<EmptyState desc="…" />`，与用户端模板的写法一致。
 */
withDefaults(
  defineProps<{
    /** 空状态文案 */
    desc?: string
    /** u-empty 的内置图标类型（list：列表为空；search：搜索无结果） */
    mode?: 'list' | 'data' | 'page' | 'search'
  }>(),
  {
    desc: '一条数据也没有～',
    mode: 'list',
  },
)
</script>

<template>
  <view class="fx-cl-ct py-30px">
    <u-empty :text="desc" :mode="mode" />
  </view>
</template>
