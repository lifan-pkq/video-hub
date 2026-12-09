import http from '../apiClient'
import type { Recording } from './types'
import type { ChenzeOptions } from './edit'

// ================= 直播录制 =================

export async function createRecording(
  url: string,
  title?: string,
  quality = 'best',
  fps = 0,
  chenzeStyle = false,
  chenze?: ChenzeOptions,
): Promise<Recording> {
  // 启动时会同步阻塞数秒解析流地址
  const { data } = await http.post<Recording>('/recordings', {
    url,
    title,
    quality,
    fps,
    chenze_style: chenzeStyle,
    ...(chenzeStyle && chenze ? { chenze } : {}),
  })
  return data
}

export async function fetchAnalysisDocument(videoId: number): Promise<string> {
  const { data } = await http.get<string>(`/understanding/${videoId}/document`, {
    responseType: 'text',
    transformResponse: [(value) => value],
  })
  return data
}

export function analysisDocumentDownloadUrl(videoId: number): string {
  return `/api/understanding/${videoId}/document?download=1`
}

export async function fetchRecordings(): Promise<Recording[]> {
  const { data } = await http.get<Recording[]>('/recordings')
  return data
}

export async function fetchRecording(id: number): Promise<Recording> {
  const { data } = await http.get<Recording>(`/recordings/${id}`)
  return data
}

export async function stopRecording(id: number): Promise<Recording> {
  const { data } = await http.post<Recording>(`/recordings/${id}/stop`)
  return data
}

/** 改录制标题（已入库的会同步视频库标题） */
export async function renameRecording(id: number, title: string): Promise<Recording> {
  const { data } = await http.patch<Recording>(`/recordings/${id}`, { title })
  return data
}

export async function deleteRecording(id: number, deleteFile: boolean): Promise<{ ok: boolean }> {
  const { data } = await http.delete<{ ok: boolean }>(`/recordings/${id}`, {
    params: { delete_file: deleteFile },
  })
  return data
}

/** 边录边看预览流地址 */
export function recordingPreviewUrl(id: number): string {
  return `/api/recordings/${id}/preview`
}
