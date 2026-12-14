<script setup lang="ts">
import type { CategoryNode, CourseCard } from '@/api/course'
import { onLoad, onPullDownRefresh, onShareAppMessage, onShareTimeline } from '@dcloudio/uni-app'
import { computed, ref } from 'vue'
import { fetchCategoryTree, fetchCoursePage } from '@/api/course'
import CourseTile from '@/components/CourseTile.vue'
import TjEmpty from '@/components/TjEmpty.vue'
import TjIcon from '@/components/TjIcon.vue'
import TjLoading from '@/components/TjLoading.vue'
import TjSkeleton from '@/components/TjSkeleton.vue'

const SHARE_TITLE = '天机学堂 · 课程分类'

definePage({ style: { enablePullDownRefresh: true } })

/**
 * 一级分类图标：按名称关键字命中，未命中统一回落到 list。
 * 纯视觉映射，不参与任何数据逻辑；靠前的规则优先（如"数据库"先于"数据"）。
 */
const ROOT_ICON_RULES: { keywords: string[], icon: string }[] = [
  { keywords: ['数据库', 'mysql', 'redis', 'sql'], icon: 'folder-add' },
  { keywords: ['人工智能', '机器学习', '深度学习', '大数据', '数据分析', '数据'], icon: 'bars' },
  { keywords: ['算法'], icon: 'tune' },
  { keywords: ['前端', 'web', 'h5'], icon: 'font' },
  { keywords: ['后端', '服务端', 'java', 'python', 'golang', 'go', 'php', 'node'], icon: 'gear' },
  { keywords: ['移动', 'android', 'ios', '鸿蒙', 'harmony', 'flutter', '客户端'], icon: 'phone' },
  { keywords: ['设计', 'ui', '交互', '视觉', '插画'], icon: 'color' },
  { keywords: ['产品'], icon: 'flag' },
  { keywords: ['运营', '营销', '增长', '新媒体', '电商'], icon: 'fire' },
  { keywords: ['测试', '质量'], icon: 'checkmarkempty' },
  { keywords: ['安全', '渗透'], icon: 'locked' },
  { keywords: ['运维', '云计算', 'linux', '服务器', 'docker', 'k8s'], icon: 'cloud-upload' },
  { keywords: ['职场', '办公', '效率', '软技能', '沟通'], icon: 'compose' },
  { keywords: ['求职', '面试', '认证', '证书', '考研'], icon: 'medal' },
  { keywords: ['英语', '外语', '日语', '语言'], icon: 'chat' },
  { keywords: ['视频', '音视频', '摄影'], icon: 'videocam' },
]

function rootIcon(name: string): string {
  const text = name.toLowerCase()
  return ROOT_ICON_RULES.find(rule => rule.keywords.some(key => text.includes(key)))?.icon ?? 'list'
}

/** 侧栏图标颜色跟随选中态，与文字色保持一致 */
function railIconColor(active: boolean): string {
  return active ? 'var(--color-main)' : 'var(--color-text-3)'
}

const roots = ref<CategoryNode[]>([])
const rootId = ref('')
const filterId = ref('')
const courses = ref<CourseCard[]>([])
const total = ref(0)
const categoryError = ref(false)
const courseError = ref(false)
const categoriesLoading = ref(true)
const coursesLoading = ref(false)
let requestId = 0

const activeRoot = computed(() => roots.value.find(item => item.id === rootId.value))
const groups = computed(() => activeRoot.value?.children ?? [])
const title = computed(() => activeRoot.value?.name ?? '全部课程')
const activeGroup = computed(() => groups.value.find(item =>
  item.id === filterId.value || item.children?.some(child => child.id === filterId.value),
))
const leaves = computed(() => activeGroup.value?.children ?? [])

async function loadCourses(): Promise<void> {
  const current = ++requestId
  coursesLoading.value = true
  courseError.value = false
  try {
    const page = await fetchCoursePage({
      categoryId: filterId.value || undefined,
      pageSize: 6,
    })
    if (current === requestId) {
      courses.value = page.list
      total.value = page.total
    }
  }
  catch {
    if (current === requestId) {
      courses.value = []
      total.value = 0
      courseError.value = true
    }
  }
  finally {
    if (current === requestId)
      coursesLoading.value = false
  }
}

async function loadCategories(): Promise<void> {
  categoriesLoading.value = true
  categoryError.value = false
  try {
    const tree = await fetchCategoryTree()
    roots.value = tree.filter(item => item.level === 1)
    if (rootId.value && !roots.value.some(item => item.id === rootId.value)) {
      rootId.value = ''
      filterId.value = ''
    }
  }
  catch {
    categoryError.value = true
  }
  finally {
    categoriesLoading.value = false
  }
}

function selectRoot(id: string): void {
  rootId.value = id
  selectFilter(id)
}

function selectFilter(id: string): void {
  if (filterId.value === id)
    return
  filterId.value = id
  courses.value = []
  total.value = 0
  void loadCourses()
}

function openCourseList(): void {
  const filter = filterId.value
  uni.navigateTo({ url: filter ? `/pages/course/list?categoryId=${encodeURIComponent(filter)}` : '/pages/course/list' })
}

function openSearch(): void {
  uni.navigateTo({ url: '/pages/search/index' })
}

onLoad(() => {
  void loadCategories()
  void loadCourses()
})

onPullDownRefresh(async () => {
  try {
    await loadCategories()
    await loadCourses()
  }
  finally {
    uni.stopPullDownRefresh()
  }
})

// 仅微信小程序生效；分类页是 tab，分享路径固定为 tab 本身。
onShareAppMessage(() => ({ title: SHARE_TITLE, path: '/pages/category/index' }))
onShareTimeline(() => ({ title: SHARE_TITLE }))
</script>

<template>
  <view class="page">
    <NavBar title="课程分类" :show-back="false" />
    <view class="mp-content px-24rpx pb-48rpx pt-16rpx">
      <!-- 搜索入口 -->
      <button
        class="search-bar mb-24rpx h-76rpx w-full flex items-center gap-14rpx rounded-38rpx px-24rpx text-left"
        @click="openSearch"
      >
        <TjIcon name="search" :size="18" color="var(--color-text-3)" />
        <text class="flex-1 text-ink-3 t-26">搜索课程</text>
        <TjIcon name="arrow-right" :size="14" color="var(--color-text-4)" />
      </button>

      <view class="grid grid-cols-[216rpx_minmax(0,1fr)] items-start gap-18rpx">
        <!-- 左侧一级分类：浅灰底 + 选中项白底、主色左条 -->
        <view class="rail">
          <button
            class="rail__item"
            :class="{ 'rail__item--on': rootId === '' }"
            @click="selectRoot('')"
          >
            <TjIcon name="list" :size="14" :color="railIconColor(rootId === '')" />
            <text class="rail__label">全部课程</text>
          </button>
          <button
            v-for="item in roots"
            :key="item.id"
            class="rail__item"
            :class="{ 'rail__item--on': item.id === rootId }"
            @click="selectRoot(item.id)"
          >
            <TjIcon :name="rootIcon(item.name)" :size="14" :color="railIconColor(item.id === rootId)" />
            <text class="rail__label">{{ item.name }}</text>
          </button>
          <view v-if="categoriesLoading" class="rail__hint">
            <TjLoading variant="inline" size="sm" text="加载中" />
          </view>
          <button v-else-if="categoryError" class="rail__retry" @click="loadCategories">
            重试分类
          </button>
        </view>

        <view class="min-w-0">
          <!-- 当前分类 + 二级/三级筛选 -->
          <view class="card-pad card-soft mb-18rpx">
            <view class="fx-between gap-8rpx">
              <text class="text-ink-3 t-22">当前分类</text>
              <button
                v-if="filterId !== rootId"
                class="h-52rpx shrink-0 fx-ct gap-4rpx rounded-26rpx bg-surface-2 px-14rpx text-ink-2 t-22"
                @click="selectFilter(rootId)"
              >
                <TjIcon name="refreshempty" :size="12" color="var(--color-text-3)" />
                重置筛选
              </button>
            </view>
            <text class="mt-4rpx block break-words text-ink t-34 t-bold">{{ title }}</text>

            <scroll-view v-if="groups.length" :key="rootId" scroll-x class="mt-16rpx w-full whitespace-nowrap">
              <view class="inline-flex items-center gap-10rpx">
                <button
                  v-for="group in groups"
                  :key="group.id"
                  class="flex items-center justify-center min-h-56rpx shrink-0 rounded-28rpx px-18rpx t-24"
                  :class="activeGroup?.id === group.id ? 'bg-main-soft text-main t-bold' : 'bg-surface-2 text-ink-2'"
                  @click="selectFilter(group.id)"
                >
                  {{ group.name }}
                </button>
              </view>
            </scroll-view>

            <view v-if="leaves.length" class="mt-16rpx flex flex-wrap gap-10rpx border-t border-border pt-16rpx">
              <button
                v-for="leaf in leaves"
                :key="leaf.id"
                class="flex items-center justify-center min-h-52rpx rounded-26rpx px-16rpx leading-tight t-22"
                :class="filterId === leaf.id ? 'bg-main-soft text-main t-bold' : 'bg-surface-2 text-ink-2'"
                @click="selectFilter(leaf.id)"
              >
                {{ leaf.name }}
              </button>
            </view>
          </view>

          <view class="mb-14rpx fx-between gap-8rpx px-4rpx">
            <view class="flex items-center gap-8rpx">
              <view class="h-26rpx w-6rpx rounded-3rpx bg-main" />
              <text class="text-ink t-28 t-bold">课程列表</text>
            </view>
            <text v-if="!coursesLoading && !courseError" class="text-ink-3 t-22">共 {{ total }} 门</text>
          </view>

          <view v-if="coursesLoading" class="fx-col gap-14rpx" aria-label="正在加载课程">
            <TjSkeleton v-for="n in 2" :key="n" :rows="2" />
          </view>
          <view v-else-if="courseError" class="card-soft fx-col items-center gap-14rpx px-24rpx py-40rpx text-center">
            <TjIcon name="info" :size="40" color="var(--color-warning)" />
            <text class="text-ink-2 t-26">课程加载失败，请重试</text>
            <button
              class="min-h-64rpx rounded-32rpx bg-main-soft px-28rpx text-main t-26 t-bold"
              @click="loadCourses"
            >
              重新加载
            </button>
          </view>
          <!-- 空态接入 TjEmpty，操作复用 selectRoot('')，未改任何加载逻辑 -->
          <view v-else-if="courses.length === 0" class="card-soft overflow-hidden">
            <TjEmpty
              icon="info"
              text="这个分类暂时没有课程"
              :action-text="rootId ? '去全部课程' : ''"
              @action="selectRoot('')"
            />
          </view>
          <template v-else>
            <view class="grid grid-cols-1 gap-14rpx min-[420px]:grid-cols-2">
              <CourseTile v-for="course in courses" :key="course.id" :course="course" />
            </view>
            <button
              v-if="total > courses.length"
              class="mt-16rpx h-76rpx w-full fx-ct gap-6rpx rounded-38rpx bg-main-soft text-main t-24 t-bold"
              @click="openCourseList"
            >
              查看全部 {{ total }} 门课
              <TjIcon name="arrow-right" :size="12" color="var(--color-main)" />
            </button>
          </template>
        </view>
      </view>
    </view>
  </view>
</template>

<style lang="scss" scoped>
/* 轻阴影代替重色块，保持页面层次 */
.card-soft {
  background: var(--color-surface);
  border-radius: var(--radius);
  box-shadow: 0 2rpx 12rpx rgba(25, 35, 43, 0.04);
}

.search-bar {
  background: var(--color-surface);
  box-shadow: 0 2rpx 12rpx rgba(25, 35, 43, 0.04);
}

/* 左栏：整体浅灰，选中项回到白底并用主色左条 + 主色文字标记 */
.rail {
  position: sticky;
  top: calc(var(--navbar-height) + env(safe-area-inset-top) + 8px);
  align-self: start;
  overflow: hidden;
  padding: 8rpx;
  border-radius: var(--radius);
  background: var(--color-surface-2);
}

.rail__item {
  display: flex;
  align-items: center;
  gap: 4rpx;
  width: 100%;
  min-height: 84rpx;
  margin: 0;
  padding: 14rpx 10rpx;
  border: 0;
  border-left: 6rpx solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-text-2);
  font-size: 24rpx;
  line-height: 1.3;
  text-align: left;

  &--on {
    border-left-color: var(--color-main);
    background: var(--color-surface);
    color: var(--color-main);
    font-weight: 600;
    box-shadow: 0 2rpx 10rpx rgba(25, 35, 43, 0.06);
  }
}

.rail__label {
  flex: 1;
  min-width: 0;
}

.rail__hint {
  display: block;
  padding: 20rpx 8rpx;
  color: var(--color-text-3);
  font-size: 22rpx;
  text-align: center;
}

.rail__retry {
  width: 100%;
  min-height: 72rpx;
  margin-top: 8rpx;
  border: 0;
  background: transparent;
  color: var(--color-main);
  font-size: 24rpx;
}
</style>
