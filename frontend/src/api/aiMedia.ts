import http from '../apiClient'

// ================= AI 媒体 / Key 池 =================

export interface AIPoolKey {
  hint: string
  available: boolean
  cooldown_seconds: number
  successes: number
  failures: number
  last_status: number | null
  last_error: string
}

export interface AIPoolStatus {
  name: string
  total: number
  available: number
  keys: AIPoolKey[]
}

export interface ConsistencyReport {
  status: 'pass' | 'review' | 'unknown' | 'skipped'
  score?: number
  reason?: string
  mismatches?: string[]
}

export interface AIImageResult {
  ok: boolean
  url: string
  name: string
  model: string
  size: number
  attempts?: number
  consistency?: ConsistencyReport
}

export async function fetchAIPool(): Promise<AIPoolStatus> {
  const { data } = await http.get<AIPoolStatus>('/ai/pool', { timeout: 15000 })
  return data
}

export interface AIImageAsset {
  id: number
  filename: string
  title: string
  prompt: string
  size: number
  width: number | null
  height: number | null
  created_at: string
  url: string
  public_url: string
  download_url: string
}

export async function fetchAIImages(): Promise<AIImageAsset[]> {
  const { data } = await http.get<AIImageAsset[]>('/ai/images', { timeout: 30000 })
  return data
}

export async function saveGeneratedAIImage(payload: {
  name: string
  title?: string
  prompt?: string
}): Promise<AIImageAsset> {
  const { data } = await http.post<AIImageAsset>('/ai/images/save', payload, { timeout: 60000 })
  return data
}

export async function uploadAIImage(file: File, title = ''): Promise<AIImageAsset> {
  const form = new FormData()
  form.append('file', file)
  form.append('title', title)
  const { data } = await http.post<AIImageAsset>('/ai/images', form, { timeout: 120000 })
  return data
}

export async function deleteAIImage(imageId: number): Promise<void> {
  await http.delete('/ai/images/' + imageId)
}

export interface AIReference {
  url: string
  data_uri: string
  name: string
  size: number
}

export async function uploadAIReference(file: File): Promise<AIReference> {
  const form = new FormData()
  form.append('file', file)
  const { data } = await http.post<AIReference>('/ai/media/references', form, { timeout: 120000 })
  return data
}

export async function generateAIImage(payload: {
  prompt: string
  size: string
  ratio: string
  images?: string[]
  character_profile_id?: string
  scene_profile_id?: string
  style_profile_id?: string
}): Promise<AIImageResult> {
  const { data } = await http.post<AIImageResult>('/ai/media/images', payload, { timeout: 300000 })
  return data
}

export async function generateAIVideo(payload: {
  prompt: string
  seconds: number
  aspect_ratio: string
  first_frame?: string
  last_frame?: string
  images?: string[]
  save_to_library?: boolean
  character_profile_id?: string
  scene_profile_id?: string
  style_profile_id?: string
  transition?: string
}): Promise<{ task_id: string; mode?: string }> {
  const { data } = await http.post<{ task_id: string }>('/ai/media/videos', payload, { timeout: 60000 })
  return data
}

export async function generateAIVideoBatch(payload: {
  shots: Array<{ prompt: string; seconds?: number; transition?: string; first_frame?: string; last_frame?: string }>
  character_profile_id?: string
  scene_profile_id?: string
  style_profile_id?: string
  aspect_ratio?: string
}): Promise<{ tasks: Array<{ task_id: string }>; count: number }> {
  const { data } = await http.post('/ai/media/batches', payload, { timeout: 60000 })
  return data
}
