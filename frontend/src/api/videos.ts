import http from '../apiClient'
import type { Video } from './types'

// ================= 视频库 =================

export async function fetchVideos(): Promise<Video[]> {
  const { data } = await http.get<Video[]>('/videos')
  return data
}

export async function uploadVideo(
  file: File,
  title: string | undefined,
  onProgress: (percent: number) => void,
): Promise<Video> {
  const form = new FormData()
  form.append('file', file)
  if (title) form.append('title', title)
  const { data } = await http.post<Video>('/videos/upload', form, {
    timeout: 0, // 上传不限时
    onUploadProgress: (e) => {
      if (e.total) onProgress(Math.round((e.loaded * 100) / e.total))
    },
  })
  return data
}

export async function deleteVideo(id: number): Promise<{ ok: boolean }> {
  const { data } = await http.delete<{ ok: boolean }>(`/videos/${id}`)
  return data
}

/** 重命名视频标题 */
export async function renameVideo(id: number, title: string): Promise<Video> {
  const { data } = await http.patch<Video>(`/videos/${id}`, { title })
  return data
}

/** 无损截取视频片段，生成新视频入库（原视频不动） */
export async function trimVideo(id: number, start: number, end: number): Promise<Video> {
  const { data } = await http.post<Video>(`/videos/${id}/trim`, { start, end })
  return data
}
