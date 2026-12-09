import http from '../apiClient'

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
