import http, { raiseApi } from '../apiClient'
import type { ParseResult, Task } from './types'

// ================= 仪表盘统计 =================

export interface Stats {
  videos: { count: number; size: number; analyzed: number; high_quality: number }
  recordings: { total: number; active: number }
  tasks: { running: number; today: number }
}

export async function fetchStats(): Promise<Stats> {
  const { data } = await http.get<Stats>('/stats')
  return data
}

// ================= 下载 =================

export async function parseDownload(text: string): Promise<ParseResult> {
  const { data } = await http.post<ParseResult>('/download/parse', { text })
  return data
}

export interface Inspiration {
  id: number
  url: string
  note: string
  created_at: string
}

export async function fetchInspirations(): Promise<Inspiration[]> {
  const { data } = await http.get<Inspiration[]>('/inspirations')
  return data
}

export async function addInspiration(url: string, note: string): Promise<Inspiration> {
  const { data } = await http.post<Inspiration>('/inspirations', { url, note })
  return data
}

export async function deleteInspiration(id: number): Promise<void> {
  await http.delete(`/inspirations/${id}`)
}

export async function createDownload(text: string): Promise<{ task_id: string }> {
  const { data } = await http.post<{ task_id: string }>('/download', { text })
  return data
}

/** 批量下载：每条文本一个任务，后端串行排队执行 */
export async function createBatchDownload(
  texts: string[],
): Promise<{ task_ids: string[]; count: number }> {
  const { data } = await http.post<{ task_ids: string[]; count: number }>('/download/batch', { texts })
  return data
}

export async function fetchTask(taskId: string): Promise<Task> {
  const { data } = await http.get<Task>(`/tasks/${taskId}`)
  return data
}

export async function cancelTask(taskId: string): Promise<{ ok: boolean }> {
  try {
    const { data } = await http.post<{ ok: boolean }>(`/tasks/${taskId}/cancel`)
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function retryTask(taskId: string): Promise<Task> {
  try {
    const { data } = await http.post<{ ok: boolean; task: Task }>(`/tasks/${encodeURIComponent(taskId)}/retry`)
    return data.task
  } catch (error) {
    raiseApi(error)
  }
}

/** 任务列表（不含日志，按创建时间倒序） */
export type TaskSummary = Omit<Task, 'logs'>

export async function fetchTasks(): Promise<TaskSummary[]> {
  const { data } = await http.get<TaskSummary[]>('/tasks')
  return data
}
