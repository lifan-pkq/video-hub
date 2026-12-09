import http from '../apiClient'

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
