<script setup lang="ts">
/**
 * 提问注意事项（移植自 H5 `pages/ask/components/AskCareful.vue`）。
 *
 * 纯静态文案，一字未改；用户端固定 344px 宽（窄屏会溢出），小程序里改成整宽卡片。
 */
</script>

<template>
  <view class="page-card">
    <view class="ft-16 ft-wt-600">
      提问注意事项
    </view>
    <view class="ft-14 leading-22px">
      <view class="my-10px">
        问答禁止这些提问
      </view>
      <view class="my-10px">
        1、禁止发布求职、交易、推广、广告类与问答无关信息将一律清理；
      </view>
      <view class="my-10px">
        2、尽可能详细描述您的问题，如标题与内容不符，或与问答无关的信息将被删除扣分；
      </view>
      <view class="my-10px">
        3、问答刷屏用户一律冻结帐号。
      </view>
    </view>
  </view>
</template>
