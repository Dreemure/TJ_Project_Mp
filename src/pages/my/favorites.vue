<script setup lang="ts">
import type { FavoriteCourse } from '@/api/favorites'
import { onReachBottom, onShow } from '@dcloudio/uni-app'
import { ref } from 'vue'
import { listFavorites, setFavorite } from '@/api/favorites'
import CourseCover from '@/components/CourseCover.vue'
import SignInRequired from '@/components/SignInRequired.vue'
import TjLoading from '@/components/TjLoading.vue'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const items = ref<FavoriteCourse[]>([])
const pageNo = ref(0)
const hasMore = ref(true)
const loading = ref(false)
const failed = ref(false)
const removing = ref('')

async function loadPage(reset = false): Promise<void> {
  if (!user.canViewAccount || loading.value || (!reset && !hasMore.value))
    return
  loading.value = true
  failed.value = false
  try {
    const page = await listFavorites(reset ? 1 : pageNo.value + 1)
    items.value = reset ? page.list : [...items.value, ...page.list]
    pageNo.value = page.pageNo
    hasMore.value = page.pageNo * page.pageSize < page.total
  }
  catch {
    failed.value = true
  }
  finally {
    loading.value = false
  }
}

async function remove(item: FavoriteCourse): Promise<void> {
  if (removing.value || loading.value)
    return
  removing.value = item.courseId
  try {
    await setFavorite({ id: item.courseId, name: item.name, coverUrl: item.coverUrl }, false)
    items.value = items.value.filter(row => row.courseId !== item.courseId)
    await loadPage(true)
  }
  catch {
    // 请求层会提示服务端错误。
  }
  finally {
    removing.value = ''
  }
}

function openCourse(id: string): void {
  uni.navigateTo({ url: `/pages/course/detail?id=${encodeURIComponent(id)}` })
}

function browseCourses(): void {
  uni.switchTab({ url: '/pages/category/index' })
}

onShow(() => {
  void loadPage(true)
})
onReachBottom(() => {
  if (!removing.value)
    void loadPage()
})
</script>

<template>
  <view class="page">
    <NavBar title="我的收藏" back-fallback="/pages/my/index" />
    <view class="mp-content fx-col gap-18rpx px-24rpx pb-48rpx pt-20rpx">
      <SignInRequired v-if="!user.canViewAccount" message="登录后查看收藏的课程。" />
      <template v-else>
        <view v-for="item in items" :key="item.courseId" class="card flex items-center gap-16rpx p-18rpx">
          <button class="h-104rpx w-154rpx shrink-0 overflow-hidden rounded-12rpx" @click="openCourse(item.courseId)">
            <CourseCover :src="item.coverUrl" :course-id="item.courseId" />
          </button>
          <button class="min-w-0 flex-1 text-left" @click="openCourse(item.courseId)">
            <text class="t-ellipsis-2 t-26 t-bold">{{ item.name || '课程暂不可用' }}</text>
          </button>
          <button
            class="min-h-56rpx shrink-0 px-8rpx t-22 text-ink-2"
            :disabled="!!removing"
            @click="remove(item)"
          >
            取消收藏
          </button>
        </view>
        <view v-if="loading" class="card-pad">
          <TjLoading :variant="items.length ? 'inline' : 'page'" text="正在加载收藏课程…" />
        </view>
        <view v-else-if="failed" class="card-pad fx-between">
          <text class="t-26 text-ink-2">收藏加载失败</text>
          <button class="min-h-56rpx px-8rpx t-26 text-main" @click="loadPage(items.length === 0)">
            重试
          </button>
        </view>
        <view v-else-if="items.length === 0" class="card-pad fx-col items-center gap-22rpx py-48rpx">
          <u-icon name="star" size="56" />
          <text class="t-30 t-bold">还没有收藏课程</text>
          <button class="btn-main px-32rpx" @click="browseCourses">
            去找课
          </button>
        </view>
      </template>
    </view>
  </view>
</template>
