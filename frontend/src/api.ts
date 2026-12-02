import http, { raiseApi } from './apiClient'

export { ApiError, errorDetail, errorMessage } from './apiClient'
export type { Problem } from './apiClient'

// ================= 类型定义（与后端契约一致） =================

export interface Video {
  id: number
  title: string
  filename: string
  size: number
  duration: number | null
  width: number | null
  height: number | null
  cover: string | null
  source_platform: string | null
  source_url: string | null
  quality_score?: number | null
  analysis_status?: 'pending' | 'running' | 'success' | 'partial' | 'failed'
  analysis_error?: string
  analysis?: {
    summary?: string
    people?: string[]
    scenes?: string[]
    emotion_tags?: string[]
    best_segments?: Array<{ start: number; end: number; reason?: string }>
  } | null
  chenze_style?: boolean
  chenze?: ChenzeOptions | null
  created_at: string
  file_url: string
  cover_url: string | null
}

export interface ParseResult {
  url: string
  title: string
  author: string
  cover_url: string
  duration: number | null
  platform: string
  video_id: string
  media_kind?: 'images' | 'video'
  image_count?: number
  available_best?: { width?: number; height?: number; format_note?: string; tbr?: number; vcodec?: string }
}

export interface GalleryImage {
  id: number
  title: string
  url: string
  download_url: string
  filename?: string
}

export interface ImageGalleryResult {
  title?: string
  count: number
  platform?: string | null
  source_url?: string | null
  query: string
}

export type TaskStatus = 'pending' | 'running' | 'success' | 'failed' | 'partial' | 'cancelled'

export interface EditTaskInput {
  mode?: 'analyze' | 'plan' | 'concat'
  video_ids?: number[]
  kinds?: string[]
  custom_prompt?: string
  target_duration?: number
  title?: string
  clips?: EditClip[]
  split_parts?: number
}

export interface TaskError {
  code?: string
  message?: string
  action?: string
}

export interface Task {
  id: string
  type: 'download' | 'edit' | 'ai' | 'narrate' | 'record' | 'motion'
  kind?: string
  title: string
  status: TaskStatus
  progress: number
  stage?: string
  input?: EditTaskInput & {
    task_id?: string
    kind?: string
    mode?: string
    video_id?: number
    instruction?: string
    max_clips?: number
    layout?: string
  chenze_style?: boolean
  chenze?: ChenzeOptions
  text_enhance?: TextEnhanceOptions
    source_captions?: SourceCaptions
    confirmed_cues?: Array<{ start: number; end: number; text: string }>
    format?: string
    fps?: number
    width?: number
    start?: number
    duration?: number | null
    title?: string
  }
  result: {
    video?: Video
    videos?: Video[]
    task_id?: string
    clips?: Array<{ video_id?: number; suggestions?: Suggestion[]; transcript?: { warning?: string; segments?: TranscriptSegment[] } }>
    download_url?: string
    output_path?: string
    warnings?: string[]
    source?: string
    source_title?: string
    pack_url?: string
    budget?: number
    video_id?: number
    layout?: string
    chenze?: ChenzeAutomation
    text_enhance?: TextEnhanceStatus
    caption_policy?: CaptionPolicy
    asr?: AsrStatus
    clip_limit?: { mode: 'cap' | 'window'; seconds: number | null; note: string }
    shorts?: DouyinShort[]
    filename?: string
    format?: string
    size?: number
    start?: number
    duration?: number
    width?: number
    fps?: number
    content_type?: string
    preview_url?: string
    image?: AIImageAsset
    ingest_error?: TaskError
    media_kind?: 'images' | 'video'
    images?: GalleryImage[]
    gallery?: ImageGalleryResult
  } | null
  error?: TaskError | null
  created_at: string
  finished_at: string | null
  logs: string[]
}

export type RecordingStatus = 'recording' | 'completed' | 'stopped' | 'failed'

export interface Recording {
  id: number
  url: string
  platform: string
  title: string
  filename: string
  status: RecordingStatus
  size: number
  duration: number | null
  error: string | null
  video_id: number | null
  quality: string
  fps: number
  created_at: string
  started_at?: string | null
  finished_at: string | null
  /** 仅 recording 状态时返回（秒）；未真正开始录制前为 0 */
  elapsed?: number
  /** 仍在解析/握手/等待首帧，计时尚未开始 */
  starting?: boolean
  chenze_style?: boolean
  chenze?: ChenzeOptions | null
  analysis_status?: Video['analysis_status'] | null
  quality_score?: number | null
  document_ready?: boolean
  document_url?: string | null
  segments?: Array<{ index: number; video_id: number; duration: number; size: number; quality_score: number; summary_status: string; document_status?: string }>
}

/** 画质档位 */
export const QUALITY_OPTIONS = [
  { value: 'best', label: '原画' },
  { value: 'high', label: '高清' },
  { value: 'medium', label: '标清' },
  { value: 'low', label: '流畅' },
]

export function qualityLabel(key: string): string {
  return QUALITY_OPTIONS.find((q) => q.value === key)?.label ?? key
}

/** 帧率档位（0 = 原始） */
export const FPS_OPTIONS = [
  { value: 0, label: '原始帧率' },
  { value: 60, label: '60 fps' },
  { value: 30, label: '30 fps' },
  { value: 24, label: '24 fps' },
]

export function fpsLabel(fps: number): string {
  return fps > 0 ? `${fps} fps` : '原始帧率'
}

// ================= axios 实例 =================

export default http

// ================= WebSocket =================

/**
 * 推导实时事件流 WebSocket 地址（ws/wss 协议自适应）。
 * 由 axios baseURL（默认 '/api'，可为绝对 URL）+ 当前页面 host 推导，
 * 结果形如 ws(s)://host/api/ws。
 */
export function getWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  try {
    const base = http.defaults.baseURL ?? '/api'
    const u = new URL(base, window.location.origin)
    return `${proto}//${u.host}${u.pathname.replace(/\/+$/, '')}/ws`
  } catch {
    return `${proto}//${window.location.host}/api/ws`
  }
}

// ================= 服务器状态 =================

export interface ServerServiceStatus {
  key: string
  name: string
  active: boolean
  latency_ms: number
  memory_mb: number | null
  pid: number | null
  detail: string
}

export interface SystemStatus {
  memory: {
    total_mb?: number
    used_mb?: number
    available_mb?: number
    percent?: number
    swap_total_mb?: number
    swap_used_mb?: number
  }
  disk: {
    total_gb?: number
    used_gb?: number
    free_gb?: number
    percent?: number
  }
  load: number[]
  uptime_seconds: number | null
  services: ServerServiceStatus[]
  checked_at: number
}

export async function fetchSystemStatus(): Promise<SystemStatus> {
  const { data } = await http.get<SystemStatus>('/system/status', { timeout: 15000 })
  return data
}

export type CapabilityState = 'ready' | 'configured' | 'unconfigured' | 'unknown' | 'limited'

export interface CapabilityStatus {
  id: string
  state: CapabilityState
  label: string
  summary: string
  next: string
}

export interface HealthReport {
  status: string
  ffmpeg: boolean
  llm: boolean
  vision: boolean
  asr: string
  disk_free_mb?: number
  capabilities?: CapabilityStatus[]
}

export async function fetchHealth(): Promise<HealthReport> {
  const { data } = await http.get<HealthReport>('/health', { timeout: 10000 })
  return data
}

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

// ================= 系统维护 =================

export interface MaintenanceStorage {
  videos: { count: number; size: number; files_size: number; covers_size: number }
  tasks: { count: number; files: number; size: number }
  temp: { files: number; size: number }
  cache: { files: number; size: number }
  logs: { files: number; size: number }
  checked_at: string
}

export interface MaintenanceSettings {
  enabled: boolean
  interval_hours: number
  retention_days: number
  clean_logs: boolean
  clear_videos: boolean
  last_run_at: string
  next_run_at: string
  last_result: Record<string, unknown> | string | null
}

export interface MaintenanceStatus {
  storage: MaintenanceStorage
  settings: MaintenanceSettings
}

export async function fetchMaintenanceStatus(): Promise<MaintenanceStatus> {
  const { data } = await http.get<MaintenanceStatus>('/maintenance/status', { timeout: 30000 })
  return data
}

export async function clearAllVideos(force = false): Promise<{ ok: boolean; videos: number; bytes: number }> {
  const { data } = await http.post<{ ok: boolean; videos: number; bytes: number }>('/maintenance/videos/clear', { force }, { timeout: 120000 })
  return data
}

export async function cleanMaintenanceLogs(retentionDays = 7): Promise<{ ok: boolean; files: number; bytes: number }> {
  const { data } = await http.post<{ ok: boolean; files: number; bytes: number }>('/maintenance/logs/clean', { retention_days: retentionDays }, { timeout: 120000 })
  return data
}

export async function saveMaintenanceSettings(payload: Omit<MaintenanceSettings, 'last_run_at' | 'next_run_at' | 'last_result'>): Promise<MaintenanceSettings> {
  const { data } = await http.put<MaintenanceSettings>('/maintenance/settings', payload)
  return data
}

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

// ================= 剪辑拼接 =================

export interface EditClip {
  video_id: number
  start: number
  end: number
  speed?: number
  freeze?: number
  kind?: 'video' | 'image'
  image_id?: number
  image_name?: string
  video_name?: string
  overlay?: boolean
  title?: string
}

export type SuggestionKind = 'silence' | 'black' | 'pause' | 'filler' | 'scene'

export interface Suggestion {
  id: string
  video_id: number
  start: number
  end: number
  kind: SuggestionKind
  action: 'drop' | 'split'
  score: number
  reason: string
  evidence: string
  recommended: boolean
  llm_action?: 'drop' | 'keep' | null
  text?: string
}

export interface DouyinShort {
  index: number
  title: string
  hashtags: string[]
  description: string
  hook?: string
  reason?: string
  start: number
  end: number
  duration: number
  score?: number | null
  layout?: string
  framing?: string
  width?: number
  height?: number
  captions_burned?: boolean
  file_url: string
  cover_url?: string
  kit_url?: string
  video_id?: number | null
  review_status?: string
  publication_approved?: boolean
  fit_label?: string | null
  end_basis?: '' | 'quiet' | 'boundary' | 'timestamp' | string
  quote_cues?: CaptionCue[]
  asr_cues?: CaptionCue[]
  text_effects?: string[]
  title_text?: string
  srt_url?: string
}

export type SourceCaptions = 'unknown' | 'burned_in' | 'none' | 'transcribe'

export interface CaptionCue {
  start: number
  end: number
  text: string
  role?: string
  origin?: 'asr' | 'user'
  confirmed?: boolean
  review_state?: 'unverified' | 'reviewed'
  low_confidence?: boolean
  review_reason?: string
}

export interface CaptionPolicy {
  source_captions: SourceCaptions | 'legacy'
  burns_transcript: boolean
  note: string
}

export interface AsrStatus {
  model: string
  preset: string
  language: string
  ok: boolean
  cache_hit?: boolean
  note: string
}

export interface TextEnhanceOptions {
  enabled?: boolean
  captions?: boolean
  title_text?: string
  style?: 'outline' | 'plain' | 'yellow'
  fade?: boolean
  emphasis?: 'none' | 'fade' | 'pop'
}

export interface TextEnhanceStatus extends TextEnhanceOptions {
  applied_effects?: string[]
  review_status?: string
  validated_chenze_style?: boolean
  audio?: string
  added_audio?: boolean
  font?: string
  typography_note?: string
}

export interface ChenzeOptions {
  display_name?: string
  douyin_id?: string
  homepage_url?: string
  column?: '' | '综艺' | '评审' | '游戏' | '通用保真'
  max_seconds?: number
  low_res?: boolean
}

export interface ChenzeReviewCandidate {
  status: string
  start: number
  end: number
  text?: string
  reason?: string
  column?: string
  fit_label?: string | null
  duration_seconds?: string
  limit_seconds?: string
  preview?: boolean
  publication_approved?: boolean
  automatic_trim?: boolean
  rights_notes?: string[]
}

export interface ChenzeAutomation {
  requested?: boolean
  applied?: boolean
  automation?: string | null
  pack_id?: string
  pack_version?: string
  column?: string
  column_source?: string
  limit_seconds?: string
  identity?: { is_self?: boolean; reason?: string; display_name?: string; douyin_id?: string }
  applied_rule_ids?: string[]
  skipped_disabled_rule_ids?: string[]
  blocked_cross_column_rule_ids?: string[]
  review_candidates?: ChenzeReviewCandidate[]
  publication_approved?: boolean
  validated_person_style?: boolean
  authorization_cleared?: boolean
}

export function editTaskPath(task: { id: string; kind?: string }): string {
  if (task.kind === 'edit.douyin') return `/edit/douyin/${encodeURIComponent(task.id)}`
  return `/edit/${encodeURIComponent(task.id)}`
}

export interface EditJob {
  id: string
  kind: string
  status: TaskStatus
  progress: number
  stage: string
  label: string
  logs: string[]
  error: TaskError | null
  result: Task['result']
  input?: Task['input']
}

export interface TranscriptSegment {
  id: string
  start: number
  end: number
  text: string
}

export async function fetchJob(id: string): Promise<EditJob> {
  try {
    const { data } = await http.get<EditJob>(`/jobs/${id}`)
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function cancelJob(id: string): Promise<EditJob> {
  try {
    const { data } = await http.post<EditJob>(`/jobs/${id}/cancel`)
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export type DouyinLayout = 'interview' | 'podcast' | 'original'

export async function startDouyinProduce(
  videoId: number,
  instruction = '',
  maxClips = 0,
  layout: DouyinLayout = 'interview',
  chenzeStyle = false,
  chenze?: ChenzeOptions,
  textEnhance?: TextEnhanceOptions,
  sourceCaptions: SourceCaptions = 'unknown',
  maxSeconds?: number,
): Promise<EditJob> {
  try {
    const { data } = await http.post<EditJob>('/edit/douyin', {
      video_id: videoId,
      instruction,
      max_clips: maxClips,
      layout,
      chenze_style: chenzeStyle,
      source_captions: sourceCaptions,
      ...(maxSeconds ? { max_seconds: maxSeconds } : {}),
      ...(chenzeStyle && chenze ? { chenze } : {}),
      ...(textEnhance ? { text_enhance: textEnhance } : {}),
    }, { timeout: 0 })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function reburnDouyinShort(
  jobId: string,
  index: number,
  cues: Array<{ start: number; end: number; text: string }>,
  titleText?: string,
  sourceCaptions?: SourceCaptions,
): Promise<{ short: DouyinShort; text_enhance?: TextEnhanceStatus; caption_policy?: CaptionPolicy; source_captions?: string }> {
  try {
    const { data } = await http.post(`/edit/douyin/${encodeURIComponent(jobId)}/shorts/${index}/reburn`, {
      cues,
      title_text: titleText,
      ...(sourceCaptions ? { source_captions: sourceCaptions } : {}),
    }, { timeout: 0 })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function retryDouyinProduce(jobId: string): Promise<EditJob> {
  try {
    const { data } = await http.post<EditJob>(`/edit/douyin/${encodeURIComponent(jobId)}/retry`, {}, { timeout: 0 })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function saveDouyinToLibrary(jobId: string, indexes: number[] = []): Promise<{
  videos: Video[]
  shorts: DouyinShort[]
  warnings: string[]
}> {
  try {
    const { data } = await http.post(`/edit/douyin/${jobId}/library`, { indexes })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function analyzeEdit(videoIds: number[]): Promise<EditJob> {
  try {
    const { data } = await http.post<EditJob>('/edit/analyze', { video_ids: videoIds }, { timeout: 0 })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function planEditSuggestions(
  videoId: number,
  suggestions: Suggestion[],
  useLlm: boolean,
  instruction = '',
): Promise<{ source: string; suggestions: Suggestion[]; warnings: string[]; drop_threshold: number }> {
  try {
    const { data } = await http.post('/edit/plan', {
      video_id: videoId,
      suggestions,
      use_llm: useLlm,
      instruction,
    })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export type HighlightSource = {
  video_id: number
  duration?: number
  title?: string
  segments?: unknown[]
  scenes?: unknown[]
  silence?: unknown[]
  black?: unknown[]
  frames?: unknown[]
  suggestions?: unknown[]
}

export type HighlightPlan = {
  source: string
  clips: Array<{ video_id: number; start: number; end: number; speed?: number; freeze?: number; reason?: string }>
  warnings: string[]
}

export async function highlightEdit(
  videos: HighlightSource[],
  instruction = '',
  useLlm = true,
): Promise<HighlightPlan> {
  try {
    const { data } = await http.post<HighlightPlan>('/edit/highlight', {
      videos,
      instruction,
      use_llm: useLlm,
    })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function exportEdit(title: string, clips: EditClip[]): Promise<EditJob> {
  try {
    const { data } = await http.post<EditJob>('/edit/export', { title, clips }, { timeout: 0 })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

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

// ================= 工具函数 =================

/** 秒 → mm:ss */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return '--:--'
  const s = Math.round(seconds)
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

/** 秒 → hh:mm:ss（录制时长） */
export function formatElapsed(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return '00:00:00'
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return [h, m, r].map((n) => String(n).padStart(2, '0')).join(':')
}

/** 字节 → MB / GB（自动进位） */
export function formatSize(bytes: number): string {
  const mb = bytes / 1024 / 1024
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`
  return `${mb.toFixed(1)} MB`
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', { hour12: false })
}

/** 相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前 */
export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return '-'
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return iso
  const diff = Math.max(0, Date.now() - t)
  const m = Math.floor(diff / 60000)
  if (m < 1) return '刚刚'
  if (m < 60) return `${m} 分钟前`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} 小时前`
  const d = Math.floor(h / 24)
  if (d < 30) return `${d} 天前`
  return formatTime(iso)
}


export const PLATFORMS: { key: string; label: string }[] = [
  { key: 'douyin', label: '抖音' },
  { key: 'xiaohongshu', label: '小红书' },
  { key: 'kuaishou', label: '快手' },
  { key: 'bilibili', label: '哔哩哔哩' },
]

export function platformLabel(key: string | null | undefined): string {
  if (!key) return '本地'
  if (key === 'direct') return '直链'
  if (key === 'unknown') return '未知'
  if (key === 'edited') return '剪辑合成'
  if (key === 'douyin_short') return '抖音成片'
  if (key === 'narrato' || key === 'narration') return '历史解说'
  if (key === 'ai_edit') return 'AI 剪辑'
  if (key === 'legacy') return '历史任务'
  // 直播录制入库的来源：live_douyin / live_bilibili / live_direct …
  if (key.startsWith('live_')) return `直播·${platformLabel(key.slice(5))}`
  return PLATFORMS.find((p) => p.key === key)?.label ?? key
}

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

export interface NarrationBeat {
  id: string
  text: string
  start: number
  end: number
  pause_after: number
  audio: 'original'
  review_state: 'unverified' | 'reviewed'
  split_note?: string
}

export interface NarrationTask {
  id: string
  video_id: number
  title: string
  status: string
  progress: number
  message: string
  result?: {
    beats?: NarrationBeat[]
    covered_seconds?: number
    stopped?: string
    audio?: string
    reviewed?: boolean
    rendered?: boolean
  }
}

export async function createNarration(videoId: number, targetSeconds: number): Promise<NarrationTask> {
  try {
    const { data } = await http.post<NarrationTask>('/narrate/tasks', {
      video_id: videoId,
      target_seconds: targetSeconds,
    }, { timeout: 300000 })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function saveNarrationScript(taskId: string, beats: NarrationBeat[]): Promise<NarrationTask> {
  try {
    const { data } = await http.post<NarrationTask>(`/narrate/tasks/${taskId}/script`, { beats }, { timeout: 30000 })
    return data
  } catch (error) {
    raiseApi(error)
  }
}

export async function renderNarration(taskId: string): Promise<NarrationTask> {
  try {
    const { data } = await http.post<NarrationTask>(`/narrate/tasks/${taskId}/render`, {}, { timeout: 300000 })
    return data
  } catch (error) {
    raiseApi(error)
  }
}
