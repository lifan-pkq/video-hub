import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from '@phosphor-icons/react'
import { previewAspect } from '../features/edit/studio'
import { Tabs } from '../ui'

const WORKBENCH_PATHS = new Set([
  '/edit',
  '/narrate',
  '/narrato',
  '/motion',
])

export function isWorkbenchPath(pathname: string) {
  if (WORKBENCH_PATHS.has(pathname)) return true
  if (/^\/edit\/.+/.test(pathname)) return true
  if (/^\/ai-drama\/[^/]+$/.test(pathname)) return true
  return false
}

/** 创作/结果类宽屏页面：侧栏自动折叠为 64px 图标轨，保留完整导航能力。 */
export function isResultPath(pathname: string) {
  if (/^\/edit\/douyin\/[^/]+$/.test(pathname)) return true
  if (/^\/edit\/[^/]+$/.test(pathname)) return true
  if (/^\/ai-drama\/[^/]+$/.test(pathname)) return true
  return false
}

export interface WorkbenchBack {
  to: string
  label: string
}

type MobilePane = 'list' | 'canvas' | 'side'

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
  sideLabel = '配置与操作',
  sideFooter,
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
  sideLabel?: string
  sideFooter?: ReactNode
  /** 中间为主预览舞台时开启暗房居中画布 */
  player?: boolean
}) {
  const [mobilePane, setMobilePane] = useState<MobilePane>('canvas')

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {back && back.length > 0 && (
            <nav className="flex shrink-0 items-center gap-1.5" aria-label="返回">
              {back.map((item) => (
                <Link
                  key={`${item.to}-${item.label}`}
                  to={item.to}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-soft bg-surface px-2.5 text-xs font-medium text-ink-2 transition-colors hover:border-line hover:bg-elevated hover:text-ink-1"
                >
                  <ArrowLeft size={14} />
                  <span>{item.label}</span>
                </Link>
              ))}
            </nav>
          )}
          <div className="min-w-0">
            <h1 className="truncate font-display text-lg font-semibold tracking-tight text-ink-1">
              {title}
            </h1>
            {subtitle && (
              <p className="truncate text-xs text-ink-3">{subtitle}</p>
            )}
          </div>
        </div>
        {extra && <div className="flex shrink-0 items-center gap-2">{extra}</div>}
      </header>

      {banner && <div className="shrink-0">{banner}</div>}

      {/* 移动端三栏切换 Tab，避免超长垂直堆叠 */}
      <div className="shrink-0 lg:hidden">
        <Tabs<MobilePane>
          full
          size="sm"
          value={mobilePane}
          onChange={setMobilePane}
          options={[
            { value: 'list', label: listLabel, badge: listCount },
            { value: 'canvas', label: '预览' },
            { value: 'side', label: sideLabel },
          ]}
        />
      </div>

      {/* 三栏创作舞台 */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden rounded-2xl border border-line-soft bg-surface lg:grid-cols-[248px_minmax(0,1fr)_360px] xl:grid-cols-[260px_minmax(0,1fr)_380px]">
        {/* 左栏：素材/条目列表 */}
        <aside
          className={`min-h-0 flex-col overflow-y-auto border-line-soft p-3 lg:flex lg:border-r ${
            mobilePane === 'list' ? 'flex' : 'hidden'
          }`}
        >
          <div className="mb-2.5 flex items-center justify-between px-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-4">
            <span>{listLabel}</span>
            {listCount != null && listCount !== '' && (
              <b className="tnum font-semibold text-ink-2">{listCount}</b>
            )}
          </div>
          <div className="min-h-0 flex-1">{list}</div>
        </aside>

        {/* 中栏：主画布/暗房播放器 */}
        <section
          aria-label={title}
          className={`min-h-0 flex-col overflow-y-auto lg:flex ${
            player
              ? 'items-center justify-center bg-[#060709] p-4'
              : 'bg-canvas/40 p-4'
          } ${mobilePane === 'canvas' ? 'flex' : 'hidden'}`}
        >
          {canvas}
        </section>

        {/* 右栏：配置/检视器 + 可选粘性底栏 */}
        <aside
          aria-label={sideLabel}
          className={`min-h-0 flex-col overflow-hidden border-line-soft lg:flex lg:border-l ${
            mobilePane === 'side' ? 'flex' : 'hidden'
          }`}
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{side}</div>
          {sideFooter && (
            <div className="shrink-0 border-t border-line-soft bg-surface/95 p-3.5 backdrop-blur">
              {sideFooter}
            </div>
          )}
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
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div
        className="relative max-h-full max-w-full overflow-hidden rounded-xl border border-white/10 bg-black shadow-pop"
        style={{ aspectRatio: ratio || '16 / 9', height: 'min(100%, 540px)' }}
      >
        <video
          key={src}
          src={src}
          poster={poster || undefined}
          controls
          playsInline
          preload="metadata"
          className="h-full w-full object-contain"
        />
      </div>
    </div>
  )
}
