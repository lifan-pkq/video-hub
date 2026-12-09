import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, ArrowClockwise, CaretDown, CaretRight, StopCircle } from '@phosphor-icons/react'
import { cancelTask, editTaskPath, errorMessage, formatRelative, retryTask, type TaskSummary } from '../api'
import { useTaskCenter } from '../context/TaskCenter'
import { Button, Drawer, Progress, toast } from '../ui'
import StatusBadge from './StatusBadge'

interface Props {
  open: boolean
  onClose: () => void
}

function taskTargetPath(task: TaskSummary): string | null {
  if (task.kind === 'edit.douyin' || task.kind?.startsWith('edit.')) return editTaskPath(task)
  if (task.kind === 'ai_drama') {
    const projectId = (task.result as { project_id?: string } | null)?.project_id
    return projectId ? `/ai-drama/${projectId}` : '/ai-drama'
  }
  if (task.kind === 'motion') return '/motion'
  if (task.kind === 'export') return '/export'
  if (task.kind === 'download') return `/download?task=${encodeURIComponent(task.id)}`
  return null
}

export default function TaskDrawer({ open, onClose }: Props) {
  const navigate = useNavigate()
  const { summaries, details, runningTasks, refreshTasks } = useTaskCenter()
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const recent = summaries.slice(0, 20)

  const handleCancel = async (id: string) => {
    setBusyId(id)
    try {
      await cancelTask(id)
      toast.success('已请求取消任务')
      await refreshTasks()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  const handleRetry = async (id: string) => {
    setBusyId(id)
    try {
      await retryTask(id)
      toast.success('已重新提交任务')
      await refreshTasks()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="任务队列"
      subtitle={runningTasks > 0 ? `${runningTasks} 个任务正在后台处理` : '最近后台任务记录'}
      width={420}
      footer={(
        <div className="flex w-full items-center justify-between gap-2">
          <Button size="sm" variant="ghost" onClick={() => void refreshTasks()}>
            刷新
          </Button>
          <Link to="/tasks" onClick={onClose}>
            <Button size="sm" variant="primary" icon={<ArrowRight size={14} />}>
              打开完整任务中心
            </Button>
          </Link>
        </div>
      )}
    >
      {recent.length === 0 ? (
        <div className="py-16 text-center text-[13px] text-ink-3">
          暂无任务记录。发起下载、智能剪辑或导出后，进度会实时出现在这里。
        </div>
      ) : (
        <div className="space-y-2.5">
          {recent.map((task) => {
            const active = task.status === 'pending' || task.status === 'running'
            const failed = task.status === 'failed' || task.status === 'cancelled'
            const expanded = expandedId === task.id
            const detail = details[task.id]
            const target = taskTargetPath(task)
            const logs = detail?.logs ?? []
            return (
              <div
                key={task.id}
                className={`rounded-xl border p-3 transition-colors ${
                  active ? 'border-accent/40 bg-accent-soft/20' : 'border-line-soft bg-fill'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <strong className="truncate text-[13px] font-medium text-ink-1">
                        {task.title || task.kind || task.id}
                      </strong>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-ink-4">
                      <span>{formatRelative(task.created_at)}</span>
                      {active && <span className="tnum text-accent">{Math.round(task.progress)}%</span>}
                    </div>
                  </div>
                  <StatusBadge status={task.status} />
                </div>

                {active && (
                  <div className="mt-2.5">
                    <Progress percent={(task.progress || 0) / 100} />
                  </div>
                )}

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : task.id)}
                    className="inline-flex items-center gap-1 text-[11px] text-ink-3 hover:text-ink-1"
                  >
                    {expanded ? <CaretDown size={12} /> : <CaretRight size={12} />}
                    {expanded ? '收起日志' : '查看日志'}
                  </button>
                  <div className="flex items-center gap-1.5">
                    {active && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busyId === task.id}
                        icon={<StopCircle size={13} />}
                        onClick={() => void handleCancel(task.id)}
                      >
                        取消
                      </Button>
                    )}
                    {failed && (task.kind === 'download' || task.kind === 'edit.douyin') && (
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busyId === task.id}
                        icon={<ArrowClockwise size={13} />}
                        onClick={() => void handleRetry(task.id)}
                      >
                        重试
                      </Button>
                    )}
                    {target && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          onClose()
                          navigate(target)
                        }}
                      >
                        进入
                      </Button>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="log-box mt-2.5 max-h-36">
                    {logs.length > 0 ? logs.slice(-20).join('\n') : (task.error?.message || '暂无日志输出')}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Drawer>
  )
}
