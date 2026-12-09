import http, { raiseApi } from '../apiClient'
import type { Task, TaskError, TaskStatus, Video } from './types'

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
