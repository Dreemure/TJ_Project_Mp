<script setup lang="ts">
import type { ChapterItem, PlayHandlePayload, SectionItem } from '../types/learning'

import type { Id } from '@/api/types'
/**
 * 学习页课程目录（移植自 H5 `pages/learning/components/Catalogue.vue`）。
 *
 * 文案、小节状态（考试 / 已学完 / 学到一半 / 未播放）与点击行为与用户端一致，
 * 差异有两处，都是随「视频不移植」一起裁掉的，不是新增：
 *   1. 用户端 Accordion（PrimeVue）→ uview-pro 的 `u-collapse` 手风琴；
 *   2. 用户端的「视频播完自动连播下一节」（`finished` + `goNext`）依赖播放器事件，
 *      小程序端没有播放器，所以不再保留 —— 相应地 `finished` 入参也去掉了。
 * 另外状态图标从用户端的 iconfont 换成 uview-pro 的 `u-icon`（小程序里没有那套字体）。
 */
import { ref, watch } from 'vue'

import { sameId } from '@/api/types'

const props = withDefaults(
  defineProps<{
    /** 章 + 小节 */
    data?: ChapterItem[]
    /** 当前选中（高亮）的小节 id，字符串形态 */
    playId?: string
  }>(),
  {
    data: () => [],
    playId: '',
  },
)

const emit = defineEmits<{
  (e: 'playHadle', payload: PlayHandlePayload): void
  (e: 'openCatalogue', chapterId: Id): void
}>()

/** 当前高亮的小节 id（统一按字符串比较，路由里的 sectionId 也是字符串） */
const activeId = ref<string>(String(props.playId))

// 页面选中别的小节时（例如按路由 sectionId 自动定位）同步高亮
watch(
  () => props.playId,
  (id) => {
    if (id)
      activeId.value = String(id)
  },
)

/** 秒 → mm:ss（用户端的 `durationText`，同样是补零的写法） */
function durationText(seconds?: number): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** 小节左侧状态图标：考试 / 已学完 / 学到一半 / 未播放（语义与用户端一致） */
function startIcon(item: SectionItem): string {
  if (item.type === 3)
    return 'file-text'
  if (item.finished === true)
    return 'checkmark-circle'
  if (item.finished === false && (item.moment ?? 0) > 0)
    return 'clock'
  return 'play-circle'
}

/** 小节是否高亮 */
const isActive = (item: SectionItem): boolean => sameId(activeId.value, item.id)

/** 点小节：考试（type 3）走考试流程，其余按视频小节选中（tp=1，与用户端一致） */
function playSection(item: SectionItem): void {
  activeId.value = String(item.id)
  emit('playHadle', { item, tp: item.type === 3 ? 3 : 1 })
}

/** 点小节上的「练习」标签：tp=2；`.stop` 阻止冒泡，避免同时触发小节选中 */
function playPractice(item: SectionItem): void {
  activeId.value = String(item.id)
  emit('playHadle', { item, tp: 2 })
}

/** 章展开时通知页面当前章 id（新增笔记 / 提问都需要 chapterId） */
function changeCollapse(name: string | number): void {
  if (name === '' || name === undefined || name === null)
    return
  emit('openCatalogue', name)
}
</script>

<template>
  <view>
    <u-empty v-if="data.length === 0" mode="list" text="暂无课程目录～" margin-top="30" />

    <u-collapse v-else accordion @change="changeCollapse">
      <u-collapse-item
        v-for="(item, index) in data"
        :key="item.id"
        :name="String(item.id)"
        :open="index === 0"
      >
        <template #title>
          <view class="fx-sb fx-al-ct pr-16px">
            <text class="ft-16 ft-wt-600 fx-1 min-w-0 text-ellipsis-1">{{ item.name }}</text>
            <text class="ml-10px shrink-0 ft-12 ft-cl-des">
              {{ durationText(item.mediaDuration) }}
            </text>
          </view>
        </template>

        <view
          v-for="it in item.sections ?? []"
          :key="it.id"
          class="fx-sb fx-al-ct py-8px leading-24px"
          @click="playSection(it)"
        >
          <view class="fx-1 fx-al-ct min-w-0">
            <u-icon
              :name="startIcon(it)"
              :size="28"
              :color="isActive(it) ? 'var(--color-main)' : 'var(--color-font3)'"
            />
            <text
              class="ml-6px fx-1 min-w-0 text-ellipsis-1"
              :class="isActive(it) ? 'text-main' : ''"
            >
              {{ it.name }}
            </text>
            <text v-if="it.hasTest" class="practice-badge" @click.stop="playPractice(it)">
              练习
            </text>
            <text v-if="it.trailer" class="ml-10px ft-12 ft-wt-600 text-danger">试看</text>
          </view>

          <text v-if="it.mediaDuration" class="ml-10px shrink-0 ft-12 ft-cl-des">
            {{ durationText(it.mediaDuration) }}
          </text>
        </view>
      </u-collapse-item>
    </u-collapse>
  </view>
</template>

<style lang="scss" scoped>
/* 用户端的小节「练习」标签（UnoCSS 表达不了 hover/选中两套配色，所以写在这里） */
.practice-badge {
  display: inline-block;
  width: 32px;
  margin-left: 8px;
  font-size: 12px;
  line-height: 16px;
  color: var(--color-white);
  text-align: center;
  background: var(--color-main);
  border-radius: 2px;
}
</style>
