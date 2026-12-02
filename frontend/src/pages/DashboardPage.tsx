import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Broadcast, DownloadSimple, FilmSlate, MagicWand, Package, SquaresFour } from '@phosphor-icons/react'
import {
  errorMessage,
  fetchHealth,
  fetchStats,
  fetchTasks,
  formatRelative,
  formatSize,
  type HealthReport,
  type Stats,
  type TaskSummary,
} from '../api'
import { Button, EmptyState, Panel, StatCard } from '../ui'
import RequestState from '../ui/RequestState'
import StatusBadge from '../components/StatusBadge'
import { WorkbenchLayout } from '../components/WorkbenchLayout'

function healthRows(health: HealthReport): Array<{ label: string; state: string; detail: string }> {
  if (health.capabilities?.length) {
    return health.capabilities.map((item) => ({
      label: item.label,
      state: item.state,
      detail: item.next ? `${item.summary} ${item.next}` : item.summary,
    }))
  }
  const asrDetail = health.asr === 'remote'
    ? '已选择外部转写。这只是配置，不代表服务已连通。'
    : health.asr === 'whisper'
      ? '已选择 Whisper。包是否能导入、模型是否已下载，这里看不出来。'
      : health.asr === 'sensevoice'
        ? '已选择 SenseVoice。引擎名不等于模型已加载或识别可用。'
        : '语音识别状态未知。'
  return [
    { label: 'ffmpeg', state: health.ffmpeg ? 'ready' : 'unconfigured', detail: health.ffmpeg ? '本机有 ffmpeg。不保证每条成片成功。' : '未安装，剪辑与导出无法出片。' },
    { label: '文本模型', state: health.llm ? 'configured' : 'unconfigured', detail: health.llm ? '已配置。没有探测连通。' : '未配置。选段会用本地规则，不会调用付费接口。' },
    { label: '画面模型', state: health.vision ? 'configured' : 'unconfigured', detail: health.vision ? '已配置。没有探测连通。' : '未配置。抽帧仍会保留。' },
    { label: '语音识别', state: health.asr ? 'unknown' : 'unconfigured', detail: asrDetail },
    {
      label: '磁盘剩余',
      state: health.disk_free_mb == null ? 'unknown' : health.disk_free_mb < 512 ? 'limited' : 'ready',
      detail: health.disk_free_mb == null
        ? '还没读到剩余空间'
        : health.disk_free_mb < 512
          ? `只剩 ${health.disk_free_mb} MB，渲染和导出会停下来`
          : `约 ${health.disk_free_mb} MB`,
    },
  ]
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [tasks, setTasks] = useState<TaskSummary[]>([])
  const [health, setHealth] = useState<HealthReport | null>(null)
  const [loading, setLoading] = useState(true)
  const [hasData, setHasData] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [statsValue, taskRows, healthValue] = await Promise.all([fetchStats(), fetchTasks(), fetchHealth()])
      setStats(statsValue)
      setTasks(taskRows)
      setHealth(healthValue)
      setHasData(true)
      setError(null)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])
  const recentTasks = tasks.slice(0, 6)

  return (
    <WorkbenchLayout
      title="工作台概览"
      subtitle="看库存、任务和本机能力。要处理具体素材，去创作工作台。"
      extra={<Link to="/workbench"><Button variant="primary" icon={<SquaresFour size={15} />}>打开工作台</Button></Link>}
      listLabel="最近任务"
      listCount={recentTasks.length}
      banner={<RequestState error={error} hasData={hasData} loading={loading} onRetry={load} />}
      list={recentTasks.length === 0 ? (
        <p className="studio-empty">下载或剪辑开始后，任务会出现在这里。</p>
      ) : (
        <div role="listbox" aria-label="最近任务">
          {recentTasks.map((task) => (
            <Link key={task.id} to="/tasks" className="stage-clip">
              <span className="stage-clip-text">
                <strong>{task.title}</strong>
                <em>{formatRelative(task.created_at)}</em>
              </span>
              <StatusBadge status={task.status} />
            </Link>
          ))}
        </div>
      )}
      canvas={(
        <div className="stage-stack">
          <div className="vh-quick-actions" aria-label="快捷入口">
            <Link to="/workbench">创作工作台</Link>
            <Link to="/edit">智能剪辑</Link>
            <Link to="/download">下载素材</Link>
            <Link to="/tasks">任务中心</Link>
          </div>
          {stats && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Link to="/videos"><StatCard label="视频素材" value={stats.videos.count} sub={`${stats.videos.high_quality} 条高质 · ${formatSize(stats.videos.size)}`} icon={<FilmSlate size={18} />} /></Link>
              <Link to="/videos"><StatCard label="已理解素材" value={stats.videos.analyzed} sub="可直接进剪辑或导出" icon={<MagicWand size={18} />} /></Link>
              <Link to="/record"><StatCard label="录制中" value={stats.recordings.active} sub={`共 ${stats.recordings.total} 条记录`} icon={<Broadcast size={18} />} /></Link>
              <Link to="/tasks"><StatCard label="进行中任务" value={stats.tasks.running} sub={`今天新增 ${stats.tasks.today} 个`} icon={<DownloadSimple size={18} />} /></Link>
            </div>
          )}
          {!stats && !loading && <p className="studio-empty">还没有读到库存数字。</p>}
        </div>
      )}
      side={(
        <div className="stage-stack">
          <Panel title="本机能力" extra={<Link to="/settings/system" className="text-xs text-accent">系统维护</Link>}>
            {!health ? (
              <p className="py-6 text-center text-[13px] text-ink-3">还没有读到健康状态</p>
            ) : (
              <ul className="space-y-2">
                {healthRows(health).map((row) => (
                  <li key={row.label} className="flex items-start gap-2 rounded-lg bg-fill px-3 py-2">
                    <span className={`status-dot mt-1 ${row.state === 'ready' ? '' : row.state === 'configured' ? 'is-mid' : 'is-off'}`} />
                    <span className="min-w-0">
                      <strong className="block text-[13px] text-ink-1">{row.label}</strong>
                      <span className="text-[11px] text-ink-4">{row.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <div className="grid gap-2">
            <Link to="/download" className="vh-card flex items-center gap-3 p-3 hover:border-accent"><DownloadSimple size={18} /><span className="text-sm text-ink-1">获取视频</span></Link>
            <Link to="/record" className="vh-card flex items-center gap-3 p-3 hover:border-accent"><Broadcast size={18} /><span className="text-sm text-ink-1">直播录制</span></Link>
            <Link to="/edit" className="vh-card flex items-center gap-3 p-3 hover:border-accent"><FilmSlate size={18} /><span className="text-sm text-ink-1">智能剪辑</span></Link>
            <Link to="/export" className="vh-card flex items-center gap-3 p-3 hover:border-accent"><Package size={18} /><span className="text-sm text-ink-1">封面与导出</span></Link>
          </div>
          {recentTasks.length === 0 && (
            <EmptyState icon={<DownloadSimple size={24} />} title="还没有任务" desc="下载或剪辑开始后，进度会出现在左侧。" action={<Link to="/download"><Button size="sm">去下载</Button></Link>} />
          )}
        </div>
      )}
    />
  )
}
