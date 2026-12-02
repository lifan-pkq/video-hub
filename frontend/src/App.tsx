import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useTheme } from './theme'
import { ConfirmHost, ToastHost } from './ui'
import CommandPalette from './components/CommandPalette'
import TaskFocusBanner from './components/TaskFocusBanner'
import { ModuleRail, isWorkbenchPath } from './components/WorkbenchLayout'
import { TaskCenterProvider, useTaskCenter } from './context/TaskCenter'

const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const WorkbenchPage = lazy(() => import('./pages/WorkbenchPage'))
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
  return <div className="page-loader" role="status"><span className="skeleton" /><span className="skeleton" /><span className="skeleton" /></div>
}

function AppContent() {
  const location = useLocation()
  useTheme()
  const { runningTasks } = useTaskCenter()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  // 业务页共用三栏工作台，不再渲染旧的全站侧栏、顶栏和移动端底栏。
  // 智能剪辑结果页仍用自己的三栏和原片比例；模块切换放在工作台顶上的一条里。
  // 404 保持简单，不套三栏。
  const stage = isWorkbenchPath(location.pathname)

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
  }, [location.pathname])

  return (
    <div className="app-shell">
      <a href="#main" className="skip-link">跳到主内容</a>
      <div className="workspace">
        <main id="main" ref={mainRef} className={`workspace-main${stage ? '' : ' workspace-simple'}`} tabIndex={-1}>
          <div key={location.pathname} className={`page-in page-container${stage ? ' page-stage' : ''}`}>
            {stage && <ModuleRail runningTasks={runningTasks} onSearch={() => setPaletteOpen(true)} />}
            <Suspense fallback={<PageLoader />}>
              <Routes location={location}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/workbench" element={<WorkbenchPage />} />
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
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <TaskFocusBanner />
      <ToastHost /><ConfirmHost />
    </div>
  )
}

export default function App() {
  return <TaskCenterProvider><AppContent /></TaskCenterProvider>
}
