import type { AIImageAsset } from './aiMedia'
import type { AsrStatus, CaptionPolicy, ChenzeAutomation, ChenzeOptions, DouyinShort, EditClip, SourceCaptions, Suggestion, TextEnhanceOptions, TextEnhanceStatus, TranscriptSegment } from './edit'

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
