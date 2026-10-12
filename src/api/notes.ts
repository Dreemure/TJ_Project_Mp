import type { ApiResponse, Id, PageDTO, PageQuery } from './types'
/**
 * 学习笔记相关接口（tj-learning 的 `/v2/notes`，网关前缀 `/learning`）。
 *
 * 三个关键事实（都是照着后端源码核出来的，不是猜的）：
 *   1. 列表接口返回 **`PageDTO<NoteVO>`**（`{total, pages, list}`），不是数组；
 *      查询参数是 `pageNo / pageSize`，老前端的 `page` 会被后端直接忽略。
 *   2. 新增/编辑笔记的表单是 `NoteFormDTO`：`{id?, content, noteMoment, isPrivate, courseId, chapterId, sectionId}`。
 *      注意小节维度是 `chapterId` + `sectionId`，老前端写的 `lessonId` 后端并不接收。
 *   3. **笔记没有自己的点赞接口**。老前端的 `/learning/v2/note/{id}` 在后端不存在，
 *      点赞统一走 tj-remark 的 `POST /remark/v2/likes`（`bizType='NOTE'`），
 *      所以本文件的点赞函数是对 `@/api/classDetails` 的薄封装，避免两处各写一份路径。
 */
import request from '@/utils/request'
import { getLikedIds, LIKE_BIZ_TYPE, putLiked } from './classDetails'
import { LEARNING_API_PREFIX } from './prefix'

// ============================================================
//  实体 / 参数
// ============================================================

/**
 * 笔记，对应后端 `NoteVO`。
 *
 * 字段名易错点：
 *   - 采集状态叫 `isGathered`（老前端的 `gathered` 是错的）；
 *   - 播放时间点叫 `noteMoment`（秒）；
 *   - 作者是 `authorId / authorName / authorIcon`；
 *   - **没有** `liked` / `likeCount` 字段 —— 点赞状态在 tj-remark，
 *     要用 `getLikedNoteIds` 单独查。
 */
export interface NoteVO {
  id: Id
  content: string
  /** 记录笔记时的视频播放时间，单位秒 */
  noteMoment?: number
  /** 是否隐私笔记 */
  isPrivate?: boolean
  /** 是否是采集来的笔记 */
  isGathered?: boolean
  /** 作者 id */
  authorId?: Id
  authorName?: string
  authorIcon?: string
  /** 笔记发布时间 */
  createTime?: string
}

/**
 * 新增 / 编辑笔记的表单，对应后端 `NoteFormDTO`。
 *
 * `noteMoment`、`isPrivate`、`courseId`、`chapterId`、`sectionId` 在后端都是 `@NotNull`：
 * 少传一个就会 400，所以这里声明成必填，让编译期拦住。
 */
export interface NoteFormDTO {
  /** 笔记内容 */
  content: string
  /** 记录笔记时的视频播放时间，单位秒 */
  noteMoment: number
  /** 是否隐私笔记 */
  isPrivate: boolean
  courseId: Id
  /** 章 id */
  chapterId: Id
  /** 小节 id */
  sectionId: Id
}

/** 编辑笔记：表单字段同上，另外带 id（后端 PUT 从路径取 id） */
export interface UpdateNoteParams extends NoteFormDTO {
  id: Id
}

/** 笔记分页查询参数，对应后端 `NotePageQuery` */
export interface NotePageQuery extends PageQuery {
  courseId?: Id
  /** 小节 id */
  sectionId?: Id
  /** 是否只查询我的笔记 */
  onlyMine?: boolean
}

// ============================================================
//  接口
// ============================================================

// 新增笔记（后端返回 void）
export function addNotes(params: NoteFormDTO): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/notes`,
    method: 'post',
    data: params,
  })
}

// 分页查询笔记（我的 / 全部由 `onlyMine` 决定）
export function getAllNotes(params: NotePageQuery): Promise<ApiResponse<PageDTO<NoteVO>>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/notes/page`,
    method: 'get',
    params,
  })
}

// 更新笔记：id 走路径，请求体是 NoteFormDTO
export function updateNotes(data: UpdateNoteParams): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/notes/${data.id}`,
    method: 'put',
    data,
  })
}

// 删除我的笔记
export function delNote(id: Id): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/notes/${id}`,
    method: 'delete',
  })
}

// 采集笔记（把别人的笔记采集到自己的列表）
export function notesGathers(id: Id): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/notes/gathers/${id}`,
    method: 'post',
  })
}

// 取消采集笔记
export function unNotesGathers(id: Id): Promise<ApiResponse<null>> {
  return request({
    url: `${LEARNING_API_PREFIX}/v2/notes/gathers/${id}`,
    method: 'delete',
  })
}

/**
 * 笔记点赞 / 取消点赞。
 *
 * 老前端的 `likeed` / `unLikeed`（两个函数、两个 HTTP 方法打 `/learning/v2/note/{id}`）
 * 已删除：后端没有这条路径。真实契约是 tj-remark 的 `POST /remark/v2/likes`，
 * 用 `liked` 布尔值区分点赞与取消。
 */
export function likeNote(bizId: Id, liked: boolean): Promise<ApiResponse<null>> {
  return putLiked({ bizId, bizType: LIKE_BIZ_TYPE.NOTE, liked })
}

/**
 * 批量查询"我点过赞的笔记 id"（笔记列表回显点赞态用）。
 *
 * 为什么需要：`NoteVO` 不含点赞状态，只能拿当前页的笔记 id 批量问一次 tj-remark。
 */
export const getLikedNoteIds = (bizIds: Id[]): Promise<ApiResponse<Id[]>> => getLikedIds(bizIds)
