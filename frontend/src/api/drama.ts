import http from '../apiClient'

// ================= AI 短剧 =================

export interface DramaShotMedia {
  name: string
  url: string
  status: string
  attempts: number
  quality?: { score: number; passed: boolean; reasons?: string[] } | null
  revision?: number
}

export interface DramaShotQuality {
  stage: string
  attempt: number
  time: string
  score: number
  passed: boolean
  reasons?: string[]
  effective_prompt?: string
  error?: string
}

export interface DramaShotBoard {
  beat: number
  label: string
  name: string
  url: string
  status: string
  prompt?: string
  quality?: { score: number; passed: boolean; reasons?: string[] } | null
  attempts?: number
  revision?: number
}

export interface DramaShot {
  id: string
  index: number
  scene: string
  action: string
  expression: string
  camera: string
  seconds: number
  dialogue: string
  characters: string[]
  prompt?: string
  frame?: string
  frame_url?: string
  // 后端实际返回的是对象，不是字符串：image/video 都是 {name,url,status,attempts,quality}
  image?: DramaShotMedia
  video?: DramaShotMedia
  video_url?: string
  storyboard?: DramaShotBoard[]
  attempts: number
  status: string
  error?: string
  recoverable?: boolean
  revision?: number
  quality_history?: DramaShotQuality[]
}

export interface DramaEpisode {
  index: number
  title: string
  summary: string
  source_excerpt?: string
  shots: DramaShot[]
  video: string
  video_url?: string
  srt: string
  srt_url?: string
  duration?: number
  status: string
}

export interface DramaCharacter {
  id: string
  name: string
  age: number | string | null
  gender: string
  appearance: string
  clothing: string
  personality: string
  profile_id: string
  anchor: string
  anchor_url?: string
  status: string
}

export interface DramaOptions {
  episodes_count: number
  shots_per_episode: number
  seconds_per_shot: number
  aspect_ratio: string
  style: string
  burn_subtitles: boolean
  max_attempts: number
  storyboard_frames?: number
}

export interface DramaEpisodeSummary {
  index: number
  title: string
  status: string
  video: string
  video_url?: string
  shots_done: number
  shots_total: number
}

export interface DramaProjectSummary {
  id: string
  title: string
  status: 'pending' | 'running' | 'success' | 'failed' | 'cancelled' | 'planned'
  stage: string
  progress: number
  error: string
  created_at: string
  updated_at: string
  options: DramaOptions
  novel_chars: number
  episodes: DramaEpisodeSummary[]
}

export interface DramaProject extends Omit<DramaProjectSummary, 'episodes'> {
  logline: string
  characters: DramaCharacter[]
  episodes: DramaEpisode[]
  logs: string[]
}

export async function fetchDramaProjects(): Promise<DramaProjectSummary[]> {
  const { data } = await http.get<DramaProjectSummary[]>('/drama/projects', { timeout: 30000 })
  return data
}

export async function createDramaProject(
  payload: { novel: string; title: string } & Partial<DramaOptions>,
): Promise<DramaProjectSummary> {
  const { data } = await http.post<DramaProjectSummary>('/drama/projects', payload, { timeout: 60000 })
  return data
}

export async function startDramaProject(id: string): Promise<DramaProjectSummary> {
  const { data } = await http.post<DramaProjectSummary>(`/drama/projects/${id}/start`, {}, { timeout: 30000 })
  return data
}

export async function fetchDramaProject(id: string): Promise<DramaProject> {
  const { data } = await http.get<DramaProject>(`/drama/projects/${id}`, { timeout: 30000 })
  return data
}

export async function resumeDramaProject(id: string): Promise<DramaProjectSummary> {
  const { data } = await http.post<DramaProjectSummary>(`/drama/projects/${id}/resume`, {}, { timeout: 30000 })
  return data
}

export async function cancelDramaProject(id: string): Promise<DramaProjectSummary> {
  const { data } = await http.post<DramaProjectSummary>(`/drama/projects/${id}/cancel`, {}, { timeout: 30000 })
  return data
}

export async function deleteDramaProject(id: string): Promise<void> {
  await http.delete(`/drama/projects/${id}`, { timeout: 30000 })
}

export type DramaShotRetryStage = 'image' | 'video' | 'all' | 'board'

export async function retryDramaShot(id: string, shotId: string, stage: DramaShotRetryStage): Promise<void> {
  await http.post(`/drama/projects/${id}/shots/${shotId}/retry`, { stage }, { timeout: 30000 })
}

export async function generateDramaStoryboard(id: string): Promise<{ started: number; skipped: string[]; panels_per_shot: number }> {
  const { data } = await http.post<{ started: number; skipped: string[]; panels_per_shot: number }>(`/drama/projects/${id}/storyboard`, {}, { timeout: 30000 })
  return data
}

export async function generateShotStoryboard(id: string, shotId: string): Promise<void> {
  await http.post(`/drama/projects/${id}/shots/${shotId}/storyboard`, {}, { timeout: 30000 })
}
