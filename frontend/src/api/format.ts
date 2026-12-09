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
