import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ClockCounterClockwise, DownloadSimple } from '@phosphor-icons/react'
import {
  cancelTask,
  retryTask,
  errorMessage,
  fetchTask,
  fetchTasks,
  type Task,
  type TaskSummary,
} from '../api'
import { useEvents, type EventMsg } from '../events'
import { Button, EmptyState, Segment, confirmDialog, toast } from '../ui'
import { WorkbenchLayout } from '../components/WorkbenchLayout'
import RequestState from '../ui/RequestState'
import TasksCard, { TaskRowSkeleton } from '../components/TasksCard'

type Filter = 'all' | 'running' | 'done' | 'failed'

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'running', label: '进行中' },
  { key: 'done', label: '已完成' },
  { key: 'failed', label: '失败' },
]

function matchFilter(t: TaskSummary, f: Filter): boolean {
  if (f === 'running') return t.status === 'pending' || t.status === 'running'
  if (f === 'done') return t.status === 'success' || t.status === 'partial'
  if (f === 'failed') return t.status === 'failed'
  return true
}

/** 兜底全量刷新间隔（实时事件由 useEvents 驱动，此处仅防丢帧） */
const FALLBACK_INTERVAL = 60_000

export default function TasksPage() {
  const navigate = useNavigate()
  const [tasks, setTasks] = useState<TaskSummary[]>([])
  const [loading, setLoading] = useState<boolean>(true)
  const [filter, setFilter] = useState<Filter>('all')
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Task | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [retryingId, setRetryingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [hasData, setHasData] = useState(false)

  // 进行中任务耗时每秒跳动
  const [now, setNow] = useState(() => Date.now())
  const hasRunning = tasks.some((t) => t.status === 'pending' || t.status === 'running')
  useEffect(() => {
    if (!hasRunning) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasRunning])

  // ================= 实时事件驱动 =================

  const onEvent = useCallback((msg: EventMsg) => {
    if (msg.type === 'snapshot') {
      setTasks(msg.tasks)
      setLoading(false)
    } else if (msg.type === 'task_updated') {
      const task = msg.task
      setTasks((prev) => {
        const idx = prev.findIndex((t) => t.id === task.id)
        if (idx >= 0) {
          const next = [...prev]
          next[idx] = task
          return next
        }
        return [task, ...prev]
      })
    }
  }, [])
  useEvents(onEvent)

  // 60s 兜底刷新：防止 WS / 降级轮询丢帧；也保证首屏在 snapshot 到达前有数据
  useEffect(() => {
    let dead = false
    const tick = async () => {
      try {
        const list = await fetchTasks()
        if (!dead) {
          setTasks(list)
          setLoading(false)
          setHasData(true)
          setLoadError(null)
        }
      } catch (error) {
        if (!dead) {
          setLoading(false)
          setLoadError(errorMessage(error))
        }
      }
    }
    void tick()
    const timer = window.setInterval(tick, FALLBACK_INTERVAL)
    return () => {
      dead = true
      window.clearInterval(timer)
    }
  }, [])

  // ================= 展开日志 =================

  const expandedTask = useMemo(
    () => (expandedId ? tasks.find((t) => t.id === expandedId) ?? null : null),
    [tasks, expandedId],
  )

  // 展开时拉详情（含日志）；任务状态/进度变化时同步刷新详情
  useEffect(() => {
    if (!expandedId) {
      setDetail(null)
      return
    }
    let dead = false
    fetchTask(expandedId)
      .then((d) => {
        if (!dead) setDetail(d)
      })
      .catch((e) => {
        if (!dead) toast.error(`加载任务详情失败：${errorMessage(e)}`)
      })
    return () => {
      dead = true
    }
  }, [expandedId, expandedTask?.status, expandedTask?.progress])

  const toggle = (t: TaskSummary) => {
    setDetail(null)
    setExpandedId((prev) => (prev === t.id ? null : t.id))
  }

  const openTask = (t: TaskSummary) => {
    const kind = t.kind || ''
    if (t.type === 'narrate' || kind.startsWith('narrate')) {
      navigate('/edit')
      return
    }
    if (t.type === 'edit' || kind.startsWith('edit')) {
      navigate(kind === 'edit.douyin' ? `/edit/douyin/${encodeURIComponent(t.id)}` : `/edit/${encodeURIComponent(t.id)}`)
      return
    }
    if (t.type === 'download') {
      navigate(`/download?task=${encodeURIComponent(t.id)}`)
      return
    }
    if (t.type === 'motion' || kind === 'motion') {
      navigate(`/motion?task=${encodeURIComponent(t.id)}`)
      return
    }
    if (t.type === 'ai' || kind.startsWith('ai')) {
      navigate(`/ai-media?task=${encodeURIComponent(t.id)}`)
      return
    }
    if (t.type === 'record' || kind.startsWith('record')) {
      navigate('/record')
      return
    }
    navigate('/tasks')
  }

  // ================= 取消任务 =================

  const handleRetry = async (t: TaskSummary) => {
    setRetryingId(t.id)
    try {
      const next = await retryTask(t.id)
      toast.success('已重新开始')
      if (next?.id && next.id !== t.id) openTask(next)
      const list = await fetchTasks()
      setTasks(list)
    } catch (e) {
      toast.error(`重试失败：${errorMessage(e)}`)
    } finally {
      setRetryingId(null)
    }
  }

  const handleCancel = async (t: TaskSummary) => {
    const ok = await confirmDialog({
      title: '取消任务',
      content: `确定要取消「${t.title}」吗？`,
      okText: '确认取消',
      cancelText: '再想想',
      danger: true,
    })
    if (!ok) return
    setCancellingId(t.id)
    try {
      await cancelTask(t.id)
      toast.success('已请求取消')
    } catch (e) {
      toast.error(`取消失败：${errorMessage(e)}`)
    } finally {
      setCancellingId(null)
    }
  }

  // ================= 派生数据 =================

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: tasks.length, running: 0, done: 0, failed: 0 }
    for (const t of tasks) {
      if (matchFilter(t, 'running')) c.running += 1
      else if (matchFilter(t, 'done')) c.done += 1
      else if (matchFilter(t, 'failed')) c.failed += 1
    }
    return c
  }, [tasks])

  const filtered = tasks.filter((t) => matchFilter(t, filter))
  const filteredKey = filtered.map((task) => task.id).join('|')
  useEffect(() => {
    const ids = filteredKey ? filteredKey.split('|') : []
    if (!ids.length) return
    if (!expandedId || !ids.includes(expandedId)) setExpandedId(ids[0])
  }, [filteredKey, expandedId])
  const selected = filtered.find((task) => task.id === expandedId) || null

  return (
    <WorkbenchLayout
      title="任务中心"
      subtitle="下载、剪辑和导出的进度。失败时会带上原因和下一步。"
      listLabel="任务"
      listCount={filtered.length}
      banner={<RequestState error={loadError} hasData={hasData} loading={loading} onRetry={() => { setLoading(true); void fetchTasks().then((list) => { setTasks(list); setHasData(true); setLoadError(null) }).catch((error) => setLoadError(errorMessage(error))).finally(() => setLoading(false)) }} />}
      list={(
        <div className="stage-stack">
          <Segment
            value={filter}
            onChange={(value) => setFilter(value as Filter)}
            options={FILTERS.map((item) => ({
              value: item.key,
              label: <>{item.label} <span className="tnum text-xs">{counts[item.key]}</span></>,
            }))}
          />
          {loading && !hasData ? <p className="studio-empty">正在读取</p> : filtered.length === 0 ? (
            <p className="studio-empty">{tasks.length === 0 ? '还没有任务' : '这个分组是空的'}</p>
          ) : filtered.map((task) => (
            <button key={task.id} type="button" className={`stage-clip ${task.id === selected?.id ? 'is-on' : ''}`} onClick={() => setExpandedId(task.id)}>
              <span className="stage-clip-text">
                <strong>{task.title}</strong>
                <em>{task.status} · {Math.round(task.progress)}%</em>
              </span>
            </button>
          ))}
        </div>
      )}
      canvas={selected ? (
        <TasksCard
          task={selected}
          now={now}
          expanded
          detail={detail}
          cancelling={cancellingId === selected.id}
          onToggle={toggle}
          onOpen={openTask}
          onCancel={handleCancel}
          onRetry={handleRetry}
          retrying={retryingId === selected.id}
        />
      ) : loading && !hasData ? (
        <div className="space-y-3">{[0, 1, 2].map((item) => <div key={item} className="vh-card p-4"><TaskRowSkeleton /></div>)}</div>
      ) : (
        <EmptyState
          icon={<ClockCounterClockwise size={26} />}
          title={tasks.length === 0 ? '暂无任务' : '该分组暂无任务'}
          desc={tasks.length === 0 ? '下载或剪辑开始后，任务会实时出现在这里' : '切换到其他分组看看'}
          action={tasks.length === 0 ? <Link to="/download"><Button variant="primary" icon={<DownloadSimple size={15} />}>去下载</Button></Link> : undefined}
        />
      )}
      side={selected ? (
        <div className="stage-stack">
          <p className="studio-fine">日志和进度在中间。取消、重试也在任务卡片上。</p>
          <Button variant="primary" onClick={() => openTask(selected)}>打开对应页面</Button>
          {(selected.status === 'pending' || selected.status === 'running') && (
            <Button variant="ghost" loading={cancellingId === selected.id} onClick={() => void handleCancel(selected)}>取消任务</Button>
          )}
          {!['pending', 'running'].includes(selected.status) && (selected.status === 'failed' || selected.status === 'cancelled') && (selected.type === 'download' || selected.kind === 'edit.douyin' || selected.kind === 'motion') && (
            <Button variant="ghost" loading={retryingId === selected.id} onClick={() => void handleRetry(selected)}>重试</Button>
          )}
        </div>
      ) : (
        <p className="studio-empty">选中一条任务后，可以打开它对应的页面。</p>
      )}
    />
  )
}
