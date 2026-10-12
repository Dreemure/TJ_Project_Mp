<script setup lang="ts">
import type { CourseVO } from '@/api/class'
import type { CategoryNode, Id } from '@/api/types'

import { onLoad } from '@dcloudio/uni-app'
/**
 * 课程搜索（移植自用户端 `TJ_Project_Protal/src/pages/classSearch/index.vue`）。
 *
 * 保留：关键词输入 + 关键词 / 结果统计 + 课程分类筛选 + 收付费筛选 + 排序 + 结果列表与空状态。
 * 砍掉（属于"只减少"）：
 *   - 用户端的翻页按钮（小程序端由 z-paging 的触底加载 + 下拉刷新替代）；
 *   - 用户端「未登录点筛选时顺手清掉关键词缓存」那套 dataCache 逻辑：小程序端没有这个 store；
 *   - 热词：用户端这一页**没有**热词入口，这里也不新造。
 *
 * query 契约与用户端完全一致（用户端在 onMounted 里同步，小程序端在 onLoad 里同步）：
 *   `?key=关键词`、`?type=categoryIdLv1|categoryIdLv2|categoryIdLv3&id=分类id`。
 * `onLoad` 拿到的都是**字符串**：id 只借 `Number()` 判断「像不像数字」，
 * 传给后端的仍是原始字符串（雪花号数值化会被截断，筛选条件就错了）。
 */
import { computed, ref } from 'vue'
import { classSeach, getClassCategorys } from '@/api/class'
import CourseCard from '@/components/CourseCard.vue'

import EmptyState from '@/components/EmptyState.vue'
import SortBar from '@/components/SortBar.vue'
import { useUserStore } from '@/stores/user'

import FilterGroup from './components/FilterGroup.vue'

definePage({
  style: {
    navigationBarTitleText: '搜索',
  },
})

/** 每页条数（与用户端一致的 12 条，同时决定 z-paging 的 pageSize） */
const PAGE_SIZE = 12

/** 分类层级取值，用于收窄 URL 上的 type 参数（与用户端同一份契约） */
const CATEGORY_TYPES = ['categoryIdLv1', 'categoryIdLv2', 'categoryIdLv3'] as const
type CategoryQueryType = (typeof CATEGORY_TYPES)[number]

/** 是否是合法的分类层级 */
function isCategoryType(value: string | undefined): value is CategoryQueryType {
  return value !== undefined && (CATEGORY_TYPES as readonly string[]).includes(value)
}

const userStore = useUserStore()

/** 输入框里的关键词（u-search 双向绑定） */
const keyword = ref('')
/** 已提交的关键词：结果统计那行与请求都用它，避免用户边打字边发请求 */
const searchKey = ref('')
/** 是否展示关键词 / 结果统计那行（清空关键词后隐藏，与用户端一致） */
const showKeyRow = ref(true)

/** 三级分类条件：按 URL 上的 type 落到对应层级，其余层级保持 undefined */
const categoryIdLv1 = ref<Id | undefined>(undefined)
const categoryIdLv2 = ref<Id | undefined>(undefined)
const categoryIdLv3 = ref<Id | undefined>(undefined)
/** 收付费：undefined 全部 / true 免费 / false 付费 */
const free = ref<boolean | undefined>(undefined)
/** 排序字段：undefined 表示推荐 */
const sortBy = ref<string | undefined>(undefined)

/** 结果总数（统计行展示，来自后端 PageDTO.total） */
const total = ref(0)
/** z-paging 绑定的列表数据与实例 */
const list = ref<CourseVO[]>([])
const paging = ref<ZPagingRef<CourseVO> | null>(null)

/** 课程分类筛选项（一级分类，与用户端 searchType.searchKeys 同源） */
const categorys = ref<CategoryNode[]>([])
const categoryOptions = computed(() => [
  { id: 'all' as const, name: '全部' },
  ...categorys.value.map(item => ({ id: item.id, name: item.name })),
])
/** 分类组当前选中项（用户端只把 activeId 传给分类组） */
const activeCategory = ref<Id | 'all'>('all')

/** 收付费筛选项（与用户端写死的三项一致，value 用 '1' / '0' 字符串） */
const freeOptions = [
  { id: 'all' as const, name: '全部' },
  { id: '1' as const, name: '免费' },
  { id: '0' as const, name: '付费' },
]
const activeFree = ref<Id | 'all'>('all')

/** 排序项（用户端的「推荐 / 最新 / 最热」，value 就是后端 sortBy 字段） */
const sortOptions = [
  { key: '推荐', value: 'all' },
  { key: '最新', value: 'publishTime' },
  { key: '最热', value: 'sold' },
]

/** 筛选项：分类拿不到时只剩「全部」，页面照常可用 */
async function loadCategorys(): Promise<void> {
  try {
    const res = await getClassCategorys()
    categorys.value = res?.data ?? []
  }
  catch {
    // 错误提示由 request 拦截器统一 toast，这里只保证不白屏
    categorys.value = []
  }
}

/**
 * z-paging 的查询回调。
 *
 * 选填参数为空时传 undefined（后端按字符串解析，空串会报错）。
 * 成功 complete(data)、失败 complete(false)（由 z-paging 展示失败重试）。
 */
async function queryList(pageNo: number, pageSize: number): Promise<void> {
  try {
    const res = await classSeach({
      pageNo,
      pageSize,
      keyword: searchKey.value || undefined,
      categoryIdLv1: categoryIdLv1.value,
      categoryIdLv2: categoryIdLv2.value,
      categoryIdLv3: categoryIdLv3.value,
      free: free.value,
      sortBy: sortBy.value,
    })
    total.value = res?.data?.total ?? 0
    paging.value?.complete(res?.data?.list ?? [])
  }
  catch {
    total.value = 0
    paging.value?.complete(false)
  }
}

/** 回到第一页重新搜索 */
function reload(): void {
  paging.value?.reload()
}

/** 点搜索（u-search 的搜索按钮 / 键盘回车都会触发，参数就是输入框的值） */
function onSearch(value?: string): void {
  const key = (value ?? keyword.value).trim()
  keyword.value = key
  searchKey.value = key
  showKeyRow.value = true
  reload()
}

/** 清空关键词（输入框的清除按钮 + 统计行里的 ✕，行为与用户端 clearSearchKey 一致） */
function clearKeyword(): void {
  keyword.value = ''
  searchKey.value = ''
  showKeyRow.value = false
  reload()
}

/** 分类筛选：切换层级前先清空三级条件，避免上一级残留（用户端同样如此） */
function onCategorySelect(id: Id | 'all'): void {
  activeCategory.value = id
  categoryIdLv1.value = undefined
  categoryIdLv2.value = undefined
  categoryIdLv3.value = undefined
  // 「全部」是界面上的哨兵值，不带给后端
  if (id !== 'all')
    categoryIdLv1.value = id
  reload()
}

/** 收付费筛选：'1' 免费 / '0' 付费 / 'all' 全部（转换口径与用户端一致） */
function onFreeSelect(id: Id | 'all'): void {
  activeFree.value = id
  free.value = id === 'all' ? undefined : Boolean(Number(id))
  reload()
}

/** 排序：'all' 是「推荐」，不传 sortBy */
function onSort(value: string): void {
  sortBy.value = value === 'all' ? undefined : value
  reload()
}

onLoad((query) => {
  const params = (query ?? {}) as Record<string, unknown>

  // 关键词：URL 的 key（用户端还兼容头部缓存，小程序端没有那个 store）
  const key = typeof params.key === 'string' ? params.key : ''
  keyword.value = key
  searchKey.value = key
  if (key)
    showKeyRow.value = true

  // 分类条件：id 只借 Number() 判断「像不像数字」，脏参数当作没传；
  // 但真正透传的是**原始字符串**（雪花号不能数值化）
  const type = typeof params.type === 'string' ? params.type : undefined
  const rawId = typeof params.id === 'string' ? params.id : undefined
  const id = rawId !== undefined && rawId !== '' && Number.isFinite(Number(rawId)) ? rawId : undefined

  if (isCategoryType(type) && id !== undefined) {
    if (type === 'categoryIdLv1')
      categoryIdLv1.value = id
    else if (type === 'categoryIdLv2')
      categoryIdLv2.value = id
    else categoryIdLv3.value = id

    // 筛选条上只有一级分类：从二级 / 三级分类跳过来时高亮回落到「全部」（用户端行为一致）
    activeCategory.value = type === 'categoryIdLv1' ? id : 'all'
  }

  void loadCategorys()
})
</script>

<template>
  <z-paging ref="paging" v-model="list" :default-page-size="PAGE_SIZE" @query="queryList">
    <!-- 搜索与筛选：固定在列表上方 -->
    <template #top>
      <view class="bg-white pd-10">
        <!-- u-search 的键盘回车触发 search、右侧按钮触发 custom，两者都走同一个提交逻辑 -->
        <u-search
          v-model="keyword"
          placeholder="搜索课程"
          :show-action="true"
          action-text="搜索"
          @search="onSearch"
          @custom="onSearch"
          @clear="clearKeyword"
        />

        <!-- 关键词与结果统计：与用户端一致，未登录或清空关键词后不展示 -->
        <view v-if="userStore.isLogin() && showKeyRow && searchKey" class="mt-10px ft-12 ft-cl-2">
          <view class="mr-10px inline-block rounded-14px border border-solid border-danger px-10px py-4px">
            <text>关键词：</text>
            <text class="text-danger">{{ searchKey }}</text>
            <u-icon class="ml-4px" name="close" size="12" color="#ff4c4c" @click="clearKeyword" />
          </view>
          <text>共找到 </text>
          <text class="text-danger">{{ total }}</text>
          <text> 门“</text>
          <text class="text-danger">{{ searchKey }}</text>
          <text>”相关课程</text>
        </view>

        <!-- 与用户端一致的页面标题与两组筛选 -->
        <text class="mt-10px block ft-16 ft-wt-600">全部课程</text>
        <FilterGroup
          title="课程分类"
          :options="categoryOptions"
          :active="activeCategory"
          @select="onCategorySelect"
        />
        <FilterGroup title="收付费" :options="freeOptions" :active="activeFree" @select="onFreeSelect" />

        <view class="mt-10px">
          <SortBar :data="sortOptions" @sort-handle="onSort" />
        </view>
      </view>
    </template>

    <view class="pd-lr-10 pd-tp-10">
      <CourseCard
        v-for="item in list"
        :key="String(item.id)"
        class="marg-bt-10"
        type="search"
        :data="item"
      />
    </view>

    <!-- 搜索无结果：文案与用户端一致；请求失败（后端没起）单独提示，不伪装成"没有结果" -->
    <template #empty="{ isLoadFailed }">
      <EmptyState
        :mode="isLoadFailed ? 'data' : 'search'"
        :desc="isLoadFailed ? '搜索结果加载失败，请下拉重试～' : '搜索结果为空！'"
      />
    </template>
  </z-paging>
</template>
