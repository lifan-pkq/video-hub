import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  DownloadSimple,
  FilmSlate,
  FilmStrip,
  Play,
  Plus,
  Sparkle,
  UploadSimple,
  VideoCamera,
} from '@phosphor-icons/react'
import {
  editTaskPath,
  errorMessage,
  fetchHealth,
  fetchStats,
  fetchTasks,
  fetchVideos,
  formatDuration,
  formatRelative,
  formatSize,
  type HealthReport,
  type Stats,
  type TaskSummary,
  type Video,
} from '../api'
import { Button, EmptyState, PageHeader, Panel, Progress, StatCard } from '../ui'
import RequestState from '../ui/RequestState'
import StatusBadge from '../components/StatusBadge'

function healthSummary(health: HealthReport) {
  if (health.capabilities?.length) return health.capabilities.slice(0, 4)
  return [
    { id: 'ffmpeg', label: 'FFmpeg', state: health.ffmpeg ? 'ready' : 'unconfigured', summary: health.ffmpeg ? '本机可用' : '未安装', next: '' },
    { id: 'llm', label: '文本模型', state: health.llm ? 'configured' : 'unconfigured', summary: health.llm ? '已配置' : '本地选段', next: '' },
    { id: 'vision', label: '画面模型', state: health.vision ? 'configured' : 'unconfigured', summary: health.vision ? '已配置' : '未配置', next: '' },
    { id: 'asr', label: '语音识别', state: health.asr ? 'configured' : 'unconfigured', summary: health.asr || '未配置', next: '' },
  ]
}

const QUICK_ACTIONS = [
  {
    to: '/library/import',
    title: '上传本地素材',
    desc: '高清原片入库，自动评估画质与内容理解',
    icon: UploadSimple,
    tone: 'text-accent bg-accent-soft',
  },
  {
    to: '/download',
    title: '链接下载与灵感',
    desc: '解析抖音/B站/小红书视频与无水印图文',
    icon: DownloadSimple,
    tone: 'text-info bg-info-soft',
  },
  {
    to: '/edit',
    title: '智能剪辑成片',
    desc: '本机转写选段，一键出竖屏视频、封面与文案',
    icon: FilmSlate,
    tone: 'text-success bg-success-soft',
  },
  {
    to: '/ai-drama',
    title: 'AI 短剧工坊',
    desc: '小说自动分集分镜，双阶段质检生成连续短剧',
    icon: FilmStrip,
    tone: 'text-warning bg-warning-soft',
  },
]

export default function DashboardPage() {
  const navigate = useNavigate()
  const [stats, setStats] = useState<Stats | null>(null)
  const [tasks, setTasks] = useState<TaskSummary[]>([])
  const [videos, setVideos] = useState<Video[]>([])
  const [health, setHealth] = useState<HealthReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [hasData, setHasData] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [statsValue, taskRows, healthValue, videoRows] = await Promise.all([
        fetchStats(),
        fetchTasks(),
        fetchHealth(),
        fetchVideos(),
      ])
      setStats(statsValue)
      setTasks(taskRows)
      setHealth(healthValue)
      setVideos(videoRows)
      setHasData(true)
      setError(null)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  const running = tasks.filter((task) => task.status === 'pending' || task.status === 'running')
  const visibleTasks = (running.length ? running : tasks).slice(0, 6)
  const recentVideos = videos.slice(0, 6)
  const latestDouyin = tasks.find((task) => task.kind === 'edit.douyin')

  return (
    <div className="space-y-6">
      <PageHeader
        title="创作工作台"
        desc="从素材入库、智能成片到多画幅交付的一站式本机工作室。"
        extra={(
          <>
            {latestDouyin && (
              <Link to={editTaskPath(latestDouyin)}>
                <Button variant="ghost" icon={<Play size={14} weight="fill" />}>
                  继续上次成片
                </Button>
              </Link>
            )}
            <Link to="/edit">
              <Button variant="secondary" icon={<Sparkle size={15} />}>开始智能剪辑</Button>
            </Link>
            <Link to="/library/import">
              <Button variant="primary" icon={<Plus size={15} />}>导入素材</Button>
            </Link>
          </>
        )}
      />

      <RequestState error={error} hasData={hasData} loading={loading} onRetry={load} />

      {/* 快捷开工区 */}
      <section aria-label="快捷入口" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {QUICK_ACTIONS.map((item) => {
          const Icon = item.icon
          return (
            <Link
              key={item.to}
              to={item.to}
              className="vh-card group flex items-start gap-3.5 p-4"
            >
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.tone}`}>
                <Icon size={20} weight="duotone" />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="flex items-center justify-between gap-1 text-[13px] font-semibold text-ink-1 group-hover:text-accent">
                  <span className="truncate">{item.title}</span>
                  <ArrowRight size={13} className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
                </strong>
                <span className="mt-1 block text-xs leading-relaxed text-ink-3">{item.desc}</span>
              </span>
            </Link>
          )
        })}
      </section>

      {/* 核心指标 */}
      {stats && (
        <section aria-label="素材与任务统计" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link to="/videos">
            <StatCard label="视频素材" value={stats.videos.count} sub={`${stats.videos.high_quality} 条高质 · ${formatSize(stats.videos.size)}`} />
          </Link>
          <Link to="/videos">
            <StatCard label="已理解素材" value={stats.videos.analyzed} sub="可直接用于智能选段" />
          </Link>
          <Link to="/record">
            <StatCard label="直播录制" value={stats.recordings.active} sub={`累计 ${stats.recordings.total} 场录制`} />
          </Link>
          <Link to="/tasks">
            <StatCard label="进行中任务" value={stats.tasks.running} sub={`今日新增 ${stats.tasks.today} 个`} />
          </Link>
        </section>
      )}

      {/* 主体：最近素材 + 实时任务流 */}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(320px,0.85fr)]">
        <Panel
          title="最近素材"
          extra={
            <Link to="/videos" className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-accent">
              全部素材 <ArrowRight size={13} />
            </Link>
          }
        >
          {recentVideos.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentVideos.map((video) => (
                <div key={video.id} className="asset-card group relative">
                  <Link to={`/videos?q=${encodeURIComponent(video.title)}`} className="block">
                    <span className="asset-thumb aspect-video">
                      <VideoCamera className="asset-fallback" size={26} />
                      {video.cover_url && (
                        <img
                          src={video.cover_url}
                          alt=""
                          loading="lazy"
                          onError={(event) => { event.currentTarget.style.display = 'none' }}
                        />
                      )}
                      <span className="timecode">{formatDuration(video.duration)}</span>
                      {video.quality_score != null && (
                        <span className="absolute left-2 top-2 z-10 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
                          {Math.round(video.quality_score)} 分
                        </span>
                      )}
                    </span>
                    <span className="block px-1.5 pb-1 pt-2.5">
                      <strong className="block truncate text-[13px] font-medium text-ink-1 group-hover:text-accent">
                        {video.title}
                      </strong>
                      <span className="mt-0.5 block text-[11px] text-ink-4">
                        {formatRelative(video.created_at)} · {formatSize(video.size)}
                      </span>
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => navigate('/edit', { state: { videoIds: [video.id] } })}
                    className="absolute right-3 top-3 z-20 inline-flex h-7 items-center gap-1 rounded-lg bg-accent px-2 text-[11px] font-medium text-white opacity-0 shadow-card transition-opacity group-hover:opacity-100 focus:opacity-100"
                  >
                    <FilmSlate size={12} /> 剪辑
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<VideoCamera size={25} />}
              title={loading ? '正在读取素材' : '从第一条素材开始'}
              desc="上传本地高清视频，或粘贴分享链接下载。入库后即可一键成片与多画幅导出。"
              action={
                <Link to="/library/import">
                  <Button variant="primary" icon={<Plus size={15} />}>导入素材</Button>
                </Link>
              }
            />
          )}
        </Panel>

        <Panel
          title={running.length ? `正在运行 (${running.length})` : '最近任务'}
          extra={<Link to="/tasks" className="text-xs text-ink-3 hover:text-accent">任务中心</Link>}
        >
          {visibleTasks.length ? (
            <div className="divide-y divide-line-soft">
              {visibleTasks.map((task) => {
                const isRunning = task.status === 'pending' || task.status === 'running'
                const target = task.kind === 'edit.douyin' ? editTaskPath(task) : '/tasks'
                return (
                  <Link key={task.id} to={target} className="block py-3 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1">
                        <strong className="block truncate text-[13px] font-medium text-ink-1 hover:text-accent">
                          {task.title}
                        </strong>
                        <span className="mt-0.5 block text-[11px] text-ink-4">
                          {formatRelative(task.created_at)} · <span className="tnum">{Math.round(task.progress)}%</span>
                        </span>
                      </div>
                      <StatusBadge status={task.status} />
                    </div>
                    {isRunning && (
                      <div className="mt-2">
                        <Progress percent={(task.progress || 0) / 100} />
                      </div>
                    )}
                  </Link>
                )
              })}
            </div>
          ) : (
            <div className="py-8 text-center">
              <p className="text-[13px] text-ink-3">暂无后台任务</p>
              <Link to="/download" className="mt-2 inline-flex items-center gap-1 text-xs text-accent hover:underline">
                <DownloadSimple size={13} /> 去下载一条素材
              </Link>
            </div>
          )}
        </Panel>
      </div>

      {/* 底部精简本机能力状态条 */}
      {health && (
        <section
          aria-label="本机能力状态"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-soft bg-surface px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {healthSummary(health).map((item) => {
              const ok = item.state === 'ready' || item.state === 'configured'
              return (
                <div key={item.id} className="flex items-center gap-2 text-xs">
                  <span className={`status-dot ${ok ? '' : 'is-mid'}`} />
                  <span className="font-medium text-ink-2">{item.label}</span>
                  <span className="text-ink-4">{item.summary}</span>
                </div>
              )
            })}
            {typeof health.disk_free_mb === 'number' && (
              <div className="flex items-center gap-1.5 text-xs text-ink-4">
                <span>可用磁盘</span>
                <span className="tnum font-medium text-ink-2">
                  {(health.disk_free_mb / 1024).toFixed(1)} GB
                </span>
              </div>
            )}
          </div>
          <Link to="/settings/system" className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-accent">
            系统状态 <ArrowRight size={12} />
          </Link>
        </section>
      )}
    </div>
  )
}
