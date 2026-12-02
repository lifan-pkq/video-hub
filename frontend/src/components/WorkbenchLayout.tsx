import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowLeft, ClockCounterClockwise, MagnifyingGlass, Video } from '@phosphor-icons/react'
import { NAV_ITEMS } from '../nav'
import { previewAspect } from '../features/edit/studio'
import ThemeToggle from './ThemeToggle'

const WORKBENCH_PATHS = new Set([
  '/',
  '/workbench',
  '/videos',
  '/images',
  '/library',
  '/library/import',
  '/edit',
  '/narrate',
  '/narrato',
  '/ai-media',
  '/ai-drama',
  '/profiles',
  '/download',
  '/record',
  '/export',
  '/motion',
  '/publish',
  '/tasks',
  '/settings/system',
  '/maintenance',
])

export function isWorkbenchPath(pathname: string) {
  if (WORKBENCH_PATHS.has(pathname)) return true
  if (/^\/edit\/.+/.test(pathname)) return true
  if (/^\/ai-drama\/[^/]+$/.test(pathname)) return true
  return false
}

function moduleActive(pathname: string, to: string) {
  if (to === '/') return pathname === '/'
  if (to === '/videos') return pathname === '/videos' || pathname.startsWith('/library')
  if (to === '/settings/system') return pathname === '/settings/system' || pathname === '/maintenance'
  return pathname === to || pathname.startsWith(`${to}/`)
}

export function ModuleRail({ runningTasks, onSearch }: { runningTasks: number; onSearch: () => void }) {
  const { pathname } = useLocation()
  return (
    <div className="module-rail">
      <Link to="/" className="module-brand" aria-label="Video Hub 工作台概览">
        <span className="brand-mark"><Video size={15} weight="fill" /></span>
        <strong>Video Hub</strong>
      </Link>
      <nav className="module-scroll" aria-label="模块">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const on = moduleActive(pathname, item.to)
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`module-link ${on ? 'active' : ''}`}
              aria-current={on ? 'page' : undefined}
            >
              <Icon size={14} />
              <span>{item.shortLabel}</span>
              {item.to === '/tasks' && runningTasks > 0 && <b className="tnum">{runningTasks}</b>}
            </Link>
          )
        })}
      </nav>
      <div className="module-tools">
        <button className="icon-button" type="button" aria-label="搜索与跳转" title="搜索与跳转 ⌘K" onClick={onSearch}>
          <MagnifyingGlass size={16} />
        </button>
        <Link to="/tasks" className="icon-button task-button" aria-label={`任务中心，${runningTasks} 个进行中`}>
          <ClockCounterClockwise size={16} />
          {runningTasks > 0 && <b>{runningTasks}</b>}
        </Link>
        <ThemeToggle />
      </div>
    </div>
  )
}

export interface WorkbenchBack {
  to: string
  label: string
}

export function WorkbenchLayout({
  title,
  subtitle,
  back,
  extra,
  banner,
  listLabel,
  listCount,
  list,
  canvas,
  side,
  player = false,
}: {
  title: string
  subtitle?: ReactNode
  back?: WorkbenchBack[]
  extra?: ReactNode
  banner?: ReactNode
  listLabel: string
  listCount?: ReactNode
  list: ReactNode
  canvas: ReactNode
  side: ReactNode
  /** 中间只有播放器时使用结果页的预览格。有表单或其它主内容时不要打开。 */
  player?: boolean
}) {
  return (
    <div className="studio studio-stage workbench-stage">
      <header className="stage-bar">
        {back && back.length > 0 && (
          <nav className="stage-nav" aria-label="返回">
            {back.map((item) => (
              <Link key={`${item.to}-${item.label}`} to={item.to} className="studio-back">
                <ArrowLeft size={16} /> {item.label}
              </Link>
            ))}
          </nav>
        )}
        <div className="stage-heading">
          <h1>{title}</h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {extra}
      </header>
      {banner}
      <div className="stage-board">
        <aside className="stage-list">
          <div className="stage-list-head">
            <span>{listLabel}</span>
            {listCount != null && listCount !== '' ? <b className="tnum">{listCount}</b> : null}
          </div>
          {list}
        </aside>
        <section className={player ? 'stage-player' : 'stage-canvas'} aria-label={title}>
          {canvas}
        </section>
        <aside className="stage-side" aria-label="详情与操作">
          {side}
        </aside>
      </div>
    </div>
  )
}

export function SourcePlayer({
  src,
  poster,
  width,
  height,
}: {
  src: string
  poster?: string | null
  width?: number | null
  height?: number | null
}) {
  const ratio = previewAspect(width, height)
  const frameWidth = Number(width)
  const frameHeight = Number(height)
  const frameRatio = Number.isFinite(frameWidth) && Number.isFinite(frameHeight) && frameWidth >= 2 && frameHeight >= 2
    ? frameWidth / frameHeight
    : 16 / 9
  return (
    <div className="studio-player" style={{ ['--frame-ratio' as string]: String(frameRatio) }}>
      <div className="studio-screen-glass" style={{ aspectRatio: ratio || '16 / 9' }}>
        <video key={src} src={src} poster={poster || undefined} controls playsInline preload="metadata" />
      </div>
    </div>
  )
}
