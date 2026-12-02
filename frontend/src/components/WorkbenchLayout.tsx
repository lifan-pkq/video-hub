import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from '@phosphor-icons/react'
import { previewAspect } from '../features/edit/studio'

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

/** 任务做完之后的结果页：全屏三栏，不带全站侧栏、顶栏和移动端底栏。 */
export function isResultPath(pathname: string) {
  // 智能剪辑结果页 /edit/douyin/:jobId。/edit 本身是出片设置，要侧栏。
  if (/^\/edit\/douyin\/[^/]+$/.test(pathname)) return true
  // 旧时间线结果 /edit/new、/edit/:taskId。
  if (/^\/edit\/[^/]+$/.test(pathname)) return true
  // AI 短剧结果页 /ai-drama/:projectId。/ai-drama 是项目列表，要侧栏。
  if (/^\/ai-drama\/[^/]+$/.test(pathname)) return true
  return false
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
