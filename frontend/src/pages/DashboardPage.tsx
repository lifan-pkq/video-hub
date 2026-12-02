import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, DownloadSimple, FilmSlate, Plus, VideoCamera } from '@phosphor-icons/react'
import {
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
import { Button, EmptyState, PageHeader, Panel, StatCard } from '../ui'
import RequestState from '../ui/RequestState'
import StatusBadge from '../components/StatusBadge'

function healthSummary(health: HealthReport) {
  if (health.capabilities?.length) return health.capabilities.slice(0, 4)
  return [
    { id: 'ffmpeg', label: 'FFmpeg', state: health.ffmpeg ? 'ready' : 'unconfigured', summary: health.ffmpeg ? '本机可用' : '未安装', next: '' },
    { id: 'llm', label: '文本模型', state: health.llm ? 'configured' : 'unconfigured', summary: health.llm ? '已配置' : '使用本地选段', next: '' },
    { id: 'vision', label: '画面模型', state: health.vision ? 'configured' : 'unconfigured', summary: health.vision ? '已配置' : '未配置', next: '' },
    { id: 'asr', label: '语音识别', state: health.asr ? 'configured' : 'unconfigured', summary: health.asr || '未配置', next: '' },
  ]
}

export default function DashboardPage() {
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
  const visibleTasks = (running.length ? running : tasks).slice(0, 5)
  const recentVideos = videos.slice(0, 6)

  return (
    <div className="space-y-6">
      <PageHeader
        title="工作台"
        desc="从素材开始，继续剪辑，或查看正在运行的任务。"
        extra={(
          <>
            <Link to="/edit"><Button variant="ghost" icon={<FilmSlate size={16} />}>开始剪辑</Button></Link>
            <Link to="/library/import"><Button variant="primary" icon={<Plus size={16} />}>导入素材</Button></Link>
          </>
        )}
      />

      <RequestState error={error} hasData={hasData} loading={loading} onRetry={load} />

      {stats && (
        <section aria-label="素材与任务统计" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Link to="/videos"><StatCard label="视频素材" value={stats.videos.count} sub={`${stats.videos.high_quality} 条高质 · ${formatSize(stats.videos.size)}`} /></Link>
          <Link to="/videos"><StatCard label="已理解素材" value={stats.videos.analyzed} sub="可直接剪辑或导出" /></Link>
          <Link to="/record"><StatCard label="录制中" value={stats.recordings.active} sub={`共 ${stats.recordings.total} 条记录`} /></Link>
          <Link to="/tasks"><StatCard label="进行中任务" value={stats.tasks.running} sub={`今天新增 ${stats.tasks.today} 个`} /></Link>
        </section>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(300px,0.8fr)]">
        <Panel
          title="最近素材"
          extra={<Link to="/videos" className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-accent">全部素材 <ArrowRight size={13} /></Link>}
        >
          {recentVideos.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentVideos.map((video) => (
                <Link key={video.id} to={`/videos?q=${encodeURIComponent(video.title)}`} className="asset-card group">
                  <span className="asset-thumb aspect-video">
                    <VideoCamera className="asset-fallback" size={26} />
                    {video.cover_url && <img src={video.cover_url} alt="" onError={(event) => { event.currentTarget.style.display = 'none' }} />}
                    <span className="timecode">{formatDuration(video.duration)}</span>
                  </span>
                  <span className="block px-1 pb-1 pt-3">
                    <strong className="block truncate text-[13px] font-medium text-ink-1 group-hover:text-accent">{video.title}</strong>
                    <span className="mt-1 block text-[11px] text-ink-4">{formatRelative(video.created_at)}</span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<VideoCamera size={25} />}
              title={loading ? '正在读取素材' : '从第一条素材开始'}
              desc="上传本地视频，或粘贴链接下载。入库后就能剪辑和导出。"
              action={<Link to="/library/import"><Button variant="primary" icon={<Plus size={15} />}>导入素材</Button></Link>}
            />
          )}
        </Panel>

        <div className="space-y-5">
          <Panel
            title={running.length ? '正在运行' : '最近任务'}
            extra={<Link to="/tasks" className="text-xs text-ink-3 hover:text-accent">任务中心</Link>}
          >
            {visibleTasks.length ? (
              <div className="divide-y divide-line-soft">
                {visibleTasks.map((task) => (
                  <Link key={task.id} to="/tasks" className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <span className="min-w-0 flex-1">
                      <strong className="block truncate text-[13px] font-medium text-ink-1">{task.title}</strong>
                      <span className="mt-1 block text-[11px] text-ink-4">{formatRelative(task.created_at)} · {Math.round(task.progress)}%</span>
                    </span>
                    <StatusBadge status={task.status} />
                  </Link>
                ))}
              </div>
            ) : (
              <div className="py-4 text-center">
                <p className="text-[13px] text-ink-3">还没有任务</p>
                <Link to="/download" className="mt-2 inline-flex items-center gap-1 text-xs text-accent"><DownloadSimple size={13} /> 下载一条素材</Link>
              </div>
            )}
          </Panel>

          <Panel title="本机能力" extra={<Link to="/settings/system" className="text-xs text-ink-3 hover:text-accent">查看详情</Link>}>
            {health ? (
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                {healthSummary(health).map((item) => (
                  <li key={item.id} className="flex items-center gap-2 rounded-lg bg-fill px-3 py-2.5">
                    <span className={`status-dot ${item.state === 'ready' || item.state === 'configured' ? '' : 'is-mid'}`} />
                    <span className="min-w-0"><strong className="block text-xs font-medium text-ink-2">{item.label}</strong><span className="block truncate text-[11px] text-ink-4">{item.summary}</span></span>
                  </li>
                ))}
              </ul>
            ) : <p className="py-3 text-xs text-ink-4">{loading ? '正在检查本机能力' : '暂时没有状态信息'}</p>}
          </Panel>
        </div>
      </div>
    </div>
  )
}
