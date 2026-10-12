<script setup lang="ts">
import type { LearningLessonVO } from '@/api/class'
/**
 * 我的课程（迁移自 `TJ_Project_Protal/src/pages/personal/myClass.vue`）。
 *
 * 保留（与 H5 同一批接口）：
 *   - 最近学习：`getMyLearning()`（后端返回**单个对象** `LearningLessonVO`，不是在数组里）；
 *   - 我的课表：`getMylessons({ pageNo, pageSize })` → `PageDTO<LearningLessonVO>`，用 z-paging 分页；
 *   - 点课程进学习页：`/pages/learning/index?id=<courseId>`（courseId 是雪花号，原样传字符串）。
 *
 * 砍掉（只减少，不新增）：
 *   1. 学习计划的统计与「创建 / 修改计划」弹窗（`getMyPlan` / `creatPlans`）：
 *      要配一个每周节数输入弹窗，属于网页端的重度操作；
 *   2. 「删除课程」（`delMyClass`）：H5 的入口挂在"已失效"课上，端上不给破坏性操作；
 *   3. H5 的「最近学习 / 学习计划 / 全部课程」三卡片布局在端上收成两张卡片。
 */
import { onLoad } from '@dcloudio/uni-app'
import dayjs from 'dayjs'

import { computed, ref } from 'vue'
import { getMyLearning, getMylessons } from '@/api/class'

import CardsTitle from './components/CardsTitle.vue'
import ClassCards from './components/ClassCards.vue'

definePage({
  style: {
    navigationBarTitleText: '我的课程',
  },
})

/** z-paging 绑定的列表（课程行） */
const list = ref<LearningLessonVO[]>([])
/** z-paging 实例：分页结束 / 失败都靠它通知组件（类型由 z-paging 的全局声明提供） */
const paging = ref<ZPagingRef<LearningLessonVO> | null>(null)

/** 最近学习（单独一个接口，与列表互不依赖） */
const learning = ref<LearningLessonVO | null>(null)
const learningLoading = ref(false)

/** 最近学习的有效日期（与 ClassCards 的算法一致；单独渲染这块时复用同一份口径） */
const learningTermText = computed(() => {
  const expire = dayjs(learning.value?.expireTime)
  if (!learning.value?.expireTime || !expire.isValid())
    return '永久有效'

  const create = dayjs(learning.value.createTime)
  return create.isValid()
    ? `${create.format('YYYY-MM-DD')} - ${expire.format('YYYY-MM-DD')}`
    : expire.format('YYYY-MM-DD')
})

/** 最近学习：失败时降级成 null（模板走「暂无最近学习记录」），不白屏 */
async function loadLearning(): Promise<void> {
  learningLoading.value = true
  try {
    const res = await getMyLearning()
    learning.value = res?.data ?? null
  }
  catch {
    // 拦截器已统一提示
    learning.value = null
  }
  finally {
    learningLoading.value = false
  }
}

/**
 * z-paging 的分页查询：`pageNo` / `pageSize` 由组件算好（第 1 页起、默认 10 条），
 * 直接透传给后端，与 `PageDTO` 契约一致。
 */
async function queryList(pageNo: number, pageSize: number): Promise<void> {
  try {
    const res = await getMylessons({ pageNo, pageSize })
    paging.value?.complete(res?.data?.list ?? [])
  }
  catch {
    // 拦截器已统一提示：交给 z-paging 的失败态（自带「点击重新加载」），不白屏
    paging.value?.complete(false)
  }
}

/** 去学习页（courseId 是雪花号：只做字符串化，不做数值化） */
function goLearning(): void {
  const courseId = learning.value?.courseId
  if (courseId === undefined || courseId === null || courseId === '')
    return
  uni.navigateTo({ url: `/pages/learning/index?id=${String(courseId)}` })
}

onLoad(() => {
  // 列表由 z-paging 自己在 mount 后拉起（auto 默认为 true），这里只补最近学习
  void loadLearning()
})
</script>

<template>
  <!--
    z-paging 的 fixed 布局默认为 true：它自己铺满屏幕，父容器不需要固定高度，
    slot 外的内容（这里是两张卡片）都放在它的默认插槽里一起滚动。
  -->
  <z-paging
    ref="paging"
    v-model="list"
    paging-class="bg-surface"
    empty-view-text="还没有已购课程"
    @query="queryList"
  >
    <view class="p-12px">
      <!-- 最近学习 -->
      <view class="page-card">
        <CardsTitle title="最近学习" />
        <view v-if="learningLoading" class="py-20px text-center ft-14 text-ink-3">
          数据加载中…
        </view>
        <view v-else-if="learning" class="fx-al-ct pt-10px" @click="goLearning">
          <image
            :src="learning.courseCoverUrl ?? ''"
            class="h-66px w-118px shrink-0 rounded-8px"
            mode="aspectFill"
          />
          <view class="ml-10px min-w-0 flex-1 ft-12">
            <view class="text-ellipsis-1 ft-14 ft-wt-500">
              {{ learning.courseName }}
            </view>
            <view>
              <text class="text-ink-3">有效日期：</text>
              <text>{{ learningTermText }}</text>
            </view>
            <view>
              <text class="text-ink-3">已学习：</text>
              <text class="text-main">{{ learning.learnedSections ?? 0 }}</text>
              <text> / {{ learning.sections ?? 0 }}</text>
            </view>
            <view v-if="learning.latestSectionName">
              <text class="text-ink-3">正在学习：</text>
              <text>第{{ learning.latestSectionIndex ?? 1 }}节 {{ learning.latestSectionName }}</text>
            </view>
          </view>
          <view class="ml-8px shrink-0">
            <u-button type="primary" size="mini" shape="circle" text="继续学习" @click.stop="goLearning" />
          </view>
        </view>
        <u-empty v-else mode="list" text="暂无最近学习记录" :margin-top="20" />
      </view>

      <!-- 我的课表 -->
      <view class="page-card">
        <CardsTitle title="我的课程" />
        <view class="pt-4px">
          <ClassCards
            v-for="item in list"
            :key="String(item.id ?? item.courseId)"
            :data="item"
          />
        </view>
      </view>
    </view>
  </z-paging>
</template>
