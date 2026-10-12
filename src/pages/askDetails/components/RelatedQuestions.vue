<script setup lang="ts">
/**
 * 相关问题（移植自 H5 `pages/ask/components/RelatedQuestions.vue`）。
 *
 * 侧栏卡片：顶部「发新问题」按钮 + 写死的相关问题列表（用户端就是静态文案，一字未改）。
 * 差异：路由换成小程序的 `uni.navigateTo`，并带上课程 id 与课程名。
 */
const props = withDefaults(
  defineProps<{
    /** 课程 id（发给提问页定位课程） */
    id?: string
    /** 课程名称 */
    title?: string
  }>(),
  { id: '', title: '' },
)

/** 发新问题 */
function goAsk(): void {
  const id = encodeURIComponent(props.id)
  const title = encodeURIComponent(props.title)
  uni.navigateTo({ url: `/pages/ask/index?id=${id}&title=${title}` })
}
</script>

<template>
  <view class="page-card">
    <view class="fx-ct pb-16px divider-b">
      <u-button type="primary" size="small" @click="goAsk">
        发新问题
      </u-button>
    </view>

    <view class="mt-10px ft-16 ft-wt-600">
      相关问题
    </view>
    <view class="ft-14 leading-24px">
      <view class="my-10px">
        自学 Java 怎么入门？
      </view>
      <view class="my-10px">
        转行学Java，月薪5k到30k，给兄弟们一些个人建议
      </view>
      <view class="my-10px">
        大家学习 Java ，是看书学习快，还是看视频学习快呢 ？
      </view>
      <view class="my-10px">
        今年32岁女生，刚开始自学 java，给自己一年时间有出路吗？
      </view>
    </view>
  </view>
</template>
