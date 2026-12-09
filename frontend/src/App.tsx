import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import {
  ClockCounterClockwise,
  List,
  MagnifyingGlass,
  SidebarSimple,
  Video,
} from '@phosphor-icons/react'
import { useTheme } from './theme'
import { MOBILE_NAV, NAV_GROUPS, NAV_ITEMS } from './nav'
import { ConfirmHost, Modal, ToastHost } from './ui'
import ThemeToggle from './components/ThemeToggle'
import CommandPalette from './components/CommandPalette'
import ErrorBoundary from './components/ErrorBoundary'
import TaskDrawer from './components/TaskDrawer'
import { isResultPath, isWorkbenchPath } from './components/WorkbenchLayout'
import { TaskCenterProvider, useTaskCenter } from './context/TaskCenter'

const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const ImportWizardPage = lazy(() => import('./pages/ImportWizardPage'))
const VideosPage = lazy(() => import('./pages/VideosPage'))
const ImagesPage = lazy(() => import('./pages/ImagesPage'))
const EditPage = lazy(() => import('./pages/EditPage'))
const EditResultPage = lazy(() => import('./pages/EditResultPage'))
const DouyinProducePage = lazy(() => import('./pages/DouyinProducePage'))
const DownloadPage = lazy(() => import('./pages/DownloadPage'))
const RecordPage = lazy(() => import('./pages/RecordPage'))
const ExportPage = lazy(() => import('./pages/ExportPage'))
const MotionPage = lazy(() => import('./pages/MotionPage'))
const TasksPage = lazy(() => import('./pages/TasksPage'))
const MaintenancePage = lazy(() => import('./pages/MaintenancePage'))
const AIMediaPage = lazy(() => import('./pages/AIMediaPage'))
const AIDramaPage = lazy(() => import('./pages/AIDramaPage'))
const AIDramaResultPage = lazy(() => import('./pages/AIDramaResultPage'))
const ProfilesPage = lazy(() => import('./pages/ProfilesPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))
const NarratePage = lazy(() => import('./pages/NarratePage'))

function PageLoader() {
  return (
    <div className="grid gap-4 pt-6 sm:grid-cols-3" role="status" aria-label="页面加载中">
      <span className="skeleton h-44 rounded-2xl" />
      <span className="skeleton h-44 rounded-2xl" />
      <span className="skeleton h-44 rounded-2xl" />
    </div>
  )
}

function AppContent() {
  const location = useLocation()
  useTheme()
  const { runningTasks, summaries } = useTaskCenter()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [userCollapsed, setUserCollapsed] = useState(false)
  const mainRef = useRef<HTMLElement>(null)

  const stage = isWorkbenchPath(location.pathname)
  const autoRail = isResultPath(location.pathname) || stage
  const rail = autoRail || userCollapsed

  const activeItem = NAV_ITEMS.find((item) =>
    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to),
  )
  const headerLabel = location.pathname.startsWith('/library/import')
    ? '导入素材'
    : location.pathname.startsWith('/library')
      ? '视频素材库'
      : location.pathname.startsWith('/edit/douyin/')
        ? '抖音成片审片台'
        : location.pathname.startsWith('/ai-drama/')
          ? 'AI 短剧项目'
          : (activeItem?.label ?? '页面未找到')

  const topRunning = summaries.find((item) => item.status === 'running' || item.status === 'pending')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
    setMoreOpen(false)
  }, [location.pathname])

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-canvas text-ink-1">
      <a href="#main" className="skip-link">跳到主内容</a>

      {/* 左侧可折叠导航：常规页 220px 展开 / 创作工作台自动折叠为 64px 图标轨 */}
      <aside
        className={`relative z-20 hidden shrink-0 flex-col border-r border-line-soft bg-surface transition-[width] duration-200 lg:flex ${
          rail ? 'w-[64px] px-2 py-3' : 'w-[220px] px-3 py-4'
        }`}
      >
        <div className={`mb-4 flex items-center ${rail ? 'justify-center' : 'justify-between px-1.5'}`}>
          <NavLink
            to="/"
            title="Video Hub 工作台"
            className="flex min-w-0 items-center gap-2.5 text-ink-1"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-white shadow-glow">
              <Video size={17} weight="fill" />
            </span>
            {!rail && (
              <span className="min-w-0">
                <strong className="block truncate font-display text-[15px] font-semibold leading-tight tracking-tight">
                  Video Hub
                </strong>
                <small className="block truncate text-[10px] tracking-wider text-ink-4">
                  CREATOR STUDIO
                </small>
              </span>
            )}
          </NavLink>
          {!rail && (
            <button
              type="button"
              onClick={() => setUserCollapsed(true)}
              aria-label="收起侧边栏"
              title="收起侧边栏"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-4 transition-colors hover:bg-fill-deep hover:text-ink-1"
            >
              <SidebarSimple size={16} />
            </button>
          )}
        </div>

        <nav className="min-h-0 flex-1 overflow-y-auto pr-0.5" aria-label="主导航">
          {NAV_GROUPS.map((group) => (
            <div key={group} className={rail ? 'mb-2 border-b border-line-soft/60 pb-2 last:border-b-0' : 'mb-3.5'}>
              {!rail && (
                <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-widest text-ink-4">
                  {group}
                </p>
              )}
              <div className="space-y-0.5">
                {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                  const Icon = item.icon
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      title={rail ? item.label : undefined}
                      className={({ isActive }) =>
                        `group relative flex h-9 items-center rounded-lg text-[13px] transition-colors ${
                          rail ? 'justify-center px-0' : 'gap-2.5 px-2.5'
                        } ${
                          isActive
                            ? 'bg-accent-soft font-medium text-accent'
                            : 'text-ink-3 hover:bg-fill-deep hover:text-ink-1'
                        }`
                      }
                    >
                      <Icon size={18} className="shrink-0" />
                      {!rail && <span className="truncate">{item.label}</span>}
                      {item.to === '/tasks' && runningTasks > 0 && (
                        <b
                          className={`tnum rounded-full bg-accent text-center text-[10px] font-semibold text-white ${
                            rail
                              ? 'absolute right-1.5 top-1.5 h-4 min-w-[16px] px-1 leading-4'
                              : 'ml-auto min-w-[18px] px-1.5 py-0.5 leading-none'
                          }`}
                        >
                          {runningTasks}
                        </b>
                      )}
                    </NavLink>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={`mt-2 flex items-center border-t border-line-soft pt-3 ${rail ? 'justify-center' : 'justify-between px-2'}`}>
          {rail ? (
            <button
              type="button"
              onClick={() => setUserCollapsed(false)}
              disabled={autoRail}
              aria-label="展开侧边栏"
              title={autoRail ? '宽屏工作台模式' : '展开侧边栏'}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-4 transition-colors hover:bg-fill-deep hover:text-ink-1 disabled:opacity-40"
            >
              <SidebarSimple size={16} />
            </button>
          ) : (
            <div className="flex items-center gap-2 text-[11px] text-ink-4">
              <span className="status-dot" />
              <span>本机创作工作区</span>
            </div>
          )}
        </div>
      </aside>

      {/* 主工作区 */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* 统一 52px 顶栏 */}
        <header className="relative z-10 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-line-soft bg-surface/80 px-4 backdrop-blur lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <NavLink to="/" className="flex items-center gap-2 lg:hidden" aria-label="工作台概览">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-white">
                <Video size={15} weight="fill" />
              </span>
              <strong className="font-display text-sm font-semibold text-ink-1">Video Hub</strong>
            </NavLink>
            <div className="hidden items-center gap-2 text-xs lg:flex">
              <span className="text-ink-4">工作区</span>
              <span className="text-ink-4">/</span>
              <strong className="font-medium text-ink-1">{headerLabel}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* 全局搜索触发器 */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden h-8 w-52 items-center gap-2 rounded-lg border border-line-soft bg-fill px-2.5 text-xs text-ink-4 transition-colors hover:border-line hover:text-ink-2 sm:flex"
            >
              <MagnifyingGlass size={14} />
              <span className="flex-1 truncate text-left">搜索素材或页面…</span>
              <kbd>⌘K</kbd>
            </button>
            <button
              type="button"
              aria-label="搜索"
              onClick={() => setPaletteOpen(true)}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 hover:bg-fill-deep hover:text-ink-1 sm:hidden"
            >
              <MagnifyingGlass size={17} />
            </button>

            {/* 全局实时任务胶囊（点击展开右侧任务抽屉） */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={`任务队列，${runningTasks} 个进行中`}
              className={`inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                runningTasks > 0
                  ? 'border-accent/40 bg-accent-soft text-accent hover:bg-accent-soft/80'
                  : 'border-line-soft bg-fill text-ink-3 hover:border-line hover:text-ink-1'
              }`}
            >
              {runningTasks > 0 ? (
                <>
                  <span className="pulse-dot h-2 w-2 rounded-full bg-accent" />
                  <span className="hidden sm:inline">处理中</span>
                  <span className="tnum font-semibold">{runningTasks}</span>
                  {topRunning && (
                    <span className="tnum hidden text-[11px] opacity-80 md:inline">
                      · {Math.round(topRunning.progress || 0)}%
                    </span>
                  )}
                </>
              ) : (
                <>
                  <ClockCounterClockwise size={15} />
                  <span className="hidden sm:inline">任务</span>
                </>
              )}
            </button>

            <ThemeToggle />
          </div>
        </header>

        {/* 页面内容区 */}
        <main
          id="main"
          ref={mainRef}
          tabIndex={-1}
          className={`min-h-0 flex-1 outline-none ${
            stage ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          <div
            className={
              stage
                ? 'flex min-h-0 flex-1 flex-col p-3 pb-20 lg:p-4 lg:pb-4'
                : 'mx-auto w-full max-w-[var(--content-width)] px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-12'
            }
          >
            <ErrorBoundary>
              <Suspense fallback={<PageLoader />}>
                <Routes location={location}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/workbench" element={<Navigate to="/" replace />} />
                  <Route path="/videos" element={<VideosPage />} />
                  <Route path="/images" element={<ImagesPage />} />
                  <Route path="/library" element={<VideosPage />} />
                  <Route path="/library/import" element={<ImportWizardPage />} />
                  <Route path="/edit" element={<EditPage />} />
                  <Route path="/edit/douyin/:jobId" element={<DouyinProducePage />} />
                  <Route path="/edit/new" element={<EditResultPage />} />
                  <Route path="/edit/:taskId" element={<EditResultPage />} />
                  <Route path="/narrate" element={<NarratePage />} />
                  <Route path="/narrato" element={<Navigate to="/narrate" replace />} />
                  <Route path="/ai-media" element={<AIMediaPage />} />
                  <Route path="/ai-drama" element={<AIDramaPage />} />
                  <Route path="/ai-drama/:projectId" element={<AIDramaResultPage />} />
                  <Route path="/profiles" element={<ProfilesPage />} />
                  <Route path="/download" element={<DownloadPage />} />
                  <Route path="/record" element={<RecordPage />} />
                  <Route path="/export" element={<ExportPage />} />
                  <Route path="/motion" element={<MotionPage />} />
                  <Route path="/publish" element={<Navigate to="/export" replace />} />
                  <Route path="/tasks" element={<TasksPage />} />
                  <Route path="/settings/system" element={<MaintenancePage />} />
                  <Route path="/maintenance" element={<Navigate to="/settings/system" replace />} />
                  <Route path="*" element={<NotFoundPage />} />
                </Routes>
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* 移动端底部悬浮 Dock */}
      <nav
        aria-label="移动端主导航"
        className="fixed inset-x-3 bottom-3 z-30 flex items-center justify-around rounded-2xl border border-line bg-elevated/95 p-1.5 shadow-pop backdrop-blur-md lg:hidden"
      >
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition-colors ${
                  isActive ? 'bg-accent-soft text-accent' : 'text-ink-3'
                }`
              }
            >
              <Icon size={19} />
              <span>{item.shortLabel}</span>
            </NavLink>
          )
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-label="更多页面"
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium ${
            moreOpen ? 'bg-accent-soft text-accent' : 'text-ink-3'
          }`}
        >
          <List size={19} />
          <span>更多</span>
        </button>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="全部工作区页面" width={520}>
        <div className="grid grid-cols-2 gap-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className="flex items-center gap-2.5 rounded-xl border border-line-soft bg-fill px-3 py-3 text-[13px] font-medium text-ink-2 transition-colors hover:border-line hover:text-ink-1"
              >
                <Icon size={18} className="text-ink-3" />
                <span className="truncate">{item.label}</span>
                {item.to === '/tasks' && runningTasks > 0 && (
                  <b className="tnum ml-auto text-xs text-accent">{runningTasks}</b>
                )}
              </NavLink>
            )
          })}
        </div>
      </Modal>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <TaskDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <ToastHost />
      <ConfirmHost />
    </div>
  )
}

export default function App() {
  return (
    <TaskCenterProvider>
      <AppContent />
    </TaskCenterProvider>
  )
}
