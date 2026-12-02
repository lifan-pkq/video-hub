import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DownloadSimple, MagnifyingGlass, VideoCamera, type Icon } from '@phosphor-icons/react'
import { fetchVideos, platformLabel, type Video } from '../api'
import { NAV_ITEMS } from '../nav'
import { Modal } from '../ui'

interface CmdItem {
  id: string
  icon: Icon
  title: string
  subtitle?: string
  keywords: string
  action: () => void
}

interface Props {
  open: boolean
  onClose: () => void
}

/** Cmd/Ctrl+K 命令面板：页面跳转 + 视频搜索 + 快捷动作 */
export default function CommandPalette({ open, onClose }: Props) {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [videos, setVideos] = useState<Video[]>([])
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  // 打开时：聚焦 + 拉取视频列表（用于搜索）
  useEffect(() => {
    if (!open) return
    setQuery('')
    setActive(0)
    window.setTimeout(() => inputRef.current?.focus(), 30)
    fetchVideos()
      .then(setVideos)
      .catch(() => {})
  }, [open])

  const items = useMemo<CmdItem[]>(() => {
    const go = (to: string) => () => {
      navigate(to)
      onClose()
    }
    const navItems: CmdItem[] = NAV_ITEMS.map((n) => ({
      id: `nav:${n.to}`,
      icon: n.icon,
      title: n.label,
      subtitle: '页面',
      keywords: `${n.label} ${n.keywords}`,
      action: go(n.to),
    }))
    const videoItems: CmdItem[] = videos.map((v) => ({
      id: `video:${v.id}`,
      icon: VideoCamera,
      title: v.title,
      subtitle: `视频 · ${platformLabel(v.source_platform)}`,
      keywords: v.title,
      action: () => {
        navigate(`/library?q=${encodeURIComponent(v.title)}`)
        onClose()
      },
    }))
    const q = query.trim().toLowerCase()
    if (!q) return navItems
    return [...navItems, ...videoItems]
      .filter((i) => i.title.toLowerCase().includes(q) || i.keywords.toLowerCase().includes(q))
      .slice(0, 12)
  }, [query, videos, navigate, onClose])

  useEffect(() => setActive(0), [query])

  // 键盘导航
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => (items.length === 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      items[active]?.action()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }

  // active 项滚进可视区
  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-idx="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!open) return null

  return (
    <Modal open={open} onClose={onClose} title="搜索与跳转" width={600} fitViewport>
      <div onKeyDown={onKeyDown}>
        <div className="flex items-center gap-2.5 rounded-xl border border-line bg-fill px-3 focus-within:border-accent">
          <MagnifyingGlass size={17} className="shrink-0 text-ink-3" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索页面或视频标题"
            aria-label="搜索页面或视频标题"
            className="h-11 w-full bg-transparent text-sm text-ink-1 outline-none placeholder:text-ink-4"
          />
          <kbd className="shrink-0">ESC</kbd>
        </div>
        <div ref={listRef} className="mt-3 max-h-[46vh] overflow-y-auto">
          {items.length === 0 ? (
            <div className="px-3 py-10 text-center text-[13px] text-ink-4">没有匹配的结果，换个关键词试试。</div>
          ) : (
            items.map((item, i) => {
              const ItemIcon = item.icon
              return (
                <button
                  key={item.id}
                  type="button"
                  data-idx={i}
                  onMouseEnter={() => setActive(i)}
                  onClick={item.action}
                  className={`cmdk-item ${i === active ? 'active' : ''}`}
                >
                  <ItemIcon size={17} className="cmdk-icon shrink-0 text-ink-4" />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  {item.subtitle && <span className="shrink-0 text-[11px] text-ink-4">{item.subtitle}</span>}
                </button>
              )
            })
          )}
        </div>
        <div className="mt-3 flex items-center gap-4 border-t border-line-soft pt-3 text-[11px] text-ink-4">
          <span>↑↓ 移动</span>
          <span>↵ 打开</span>
          <span className="ml-auto hidden items-center gap-1 sm:flex">
            <DownloadSimple size={11} /> 视频结果会跳到素材库
          </span>
        </div>
      </div>
    </Modal>
  )
}
