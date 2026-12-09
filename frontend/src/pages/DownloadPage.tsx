import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CaretDown, DownloadSimple, Link as LinkIcon, Trash } from '@phosphor-icons/react'
import {
  addInspiration,
  createBatchDownload,
  deleteInspiration,
  errorDetail,
  errorMessage,
  fetchInspirations,
  fetchTask,
  parseDownload,
  type Inspiration,
  type ParseResult,
  type Problem,
  type Task,
} from '../api'
import { Alert, Button, EmptyState, Input, PageHeader, Panel, ProblemAlert, Progress, TextArea, toast } from '../ui'
import StatusBadge from '../components/StatusBadge'
import { usePolling } from '../hooks/usePolling'

export default function DownloadPage() {
  const [searchParams] = useSearchParams()
  const [text, setText] = useState('')
  const [parsed, setParsed] = useState<ParseResult | null>(null)
  const [parsing, setParsing] = useState(false)
  const [tasks, setTasks] = useState<Task[]>([])
  const [downloading, setDownloading] = useState(false)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [inspirations, setInspirations] = useState<Inspiration[]>([])
  const [inspirationUrl, setInspirationUrl] = useState('')
  const [note, setNote] = useState('')
  const [notesOpen, setNotesOpen] = useState(false)
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null)

  const loadInspirations = useCallback(async () => {
    try {
      setInspirations(await fetchInspirations())
    } catch (error) {
      toast.error('灵感库加载失败：' + errorMessage(error))
    }
  }, [])

  useEffect(() => { void loadInspirations() }, [loadInspirations])

  useEffect(() => {
    const focus = searchParams.get('task')
    if (!focus) return
    void fetchTask(focus).then((task) => {
      setTasks((current) => current.some((item) => item.id === task.id) ? current : [task, ...current])
      setActiveTaskId(task.id)
    }).catch((error) => setProblem(errorDetail(error)))
  }, [searchParams])

  const tasksRef = useRef(tasks)
  tasksRef.current = tasks
  const hasActiveTasks = tasks.some((task) => task.status === 'pending' || task.status === 'running')

  const refreshActiveTasks = useCallback(async () => {
    const activeIds = tasksRef.current
      .filter((task) => task.status === 'pending' || task.status === 'running')
      .map((task) => task.id)
    if (activeIds.length === 0) return
    const updated = await Promise.all(activeIds.map((id) => fetchTask(id).catch(() => null)))
    const byId = new Map<string, Task>()
    updated.forEach((item) => {
      if (item) byId.set(item.id, item)
    })
    if (byId.size === 0) return
    setTasks((current) => current.map((task) => byId.get(task.id) ?? task))
  }, [])

  usePolling(refreshActiveTasks, 2500, { enabled: hasActiveTasks })

  const parse = async () => {
    const first = text.split('\n').map((line) => line.trim()).find(Boolean)
    if (!first) {
      setProblem({ code: 'url_missing', message: '还没有可解析的链接。', action: '先粘贴一条以 http 开头的视频或图文链接。' })
      return
    }
    setParsing(true)
    setProblem(null)
    try {
      setParsed(await parseDownload(first))
    } catch (error) {
      setParsed(null)
      setProblem(errorDetail(error))
    } finally {
      setParsing(false)
    }
  }

  const download = async () => {
    const links = text.split('\n').map((line) => line.trim()).filter(Boolean)
    if (!links.length) {
      setProblem({ code: 'url_missing', message: '还没有可下载的链接。', action: '每行粘贴一条视频或图文链接，再开始下载。' })
      return
    }
    setDownloading(true)
    setProblem(null)
    try {
      const result = await createBatchDownload(links)
      const rows = await Promise.all(result.task_ids.map((id) => fetchTask(id)))
      setTasks(rows)
      setActiveTaskId(rows[0]?.id ?? null)
      toast.success(`已提交 ${result.count} 个下载`)
    } catch (error) {
      setProblem(errorDetail(error))
    } finally {
      setDownloading(false)
    }
  }

  const saveInspiration = async () => {
    if (!inspirationUrl.trim()) {
      toast.warning('先填写要记下来的链接')
      return
    }
    try {
      await addInspiration(inspirationUrl.trim(), note.trim())
      setInspirationUrl('')
      setNote('')
      await loadInspirations()
      toast.success('灵感笔记已保存')
    } catch (error) {
      toast.error('保存失败：' + errorMessage(error))
    }
  }

  const activeTask = tasks.find((task) => task.id === activeTaskId) || tasks[0] || null

  return (
    <div>
      <PageHeader
        title="下载视频和图文"
        desc="每行粘贴一条分享链接。视频进入视频素材库，图文原图进入图片素材库。"
        extra={<Link to="/tasks"><Button variant="ghost">任务中心</Button></Link>}
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)]">
        <Panel title="下载链接" className="min-w-0">
          <label className="block">
            <span className="mb-2 block text-xs font-medium text-ink-3">视频或图文链接</span>
            <TextArea value={text} onChange={(value) => { setText(value); setParsed(null) }} rows={8} placeholder={'https://…\nhttps://…'} />
          </label>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" loading={parsing} onClick={() => void parse()}>解析第一条</Button>
              <Link to="/library/import"><Button variant="text">改用本地导入</Button></Link>
            </div>
            <Button variant="primary" icon={<DownloadSimple size={16} />} loading={downloading} onClick={() => void download()}>开始下载</Button>
          </div>
          {problem && <ProblemAlert className="mt-4" message={problem.message} action={problem.action} />}
          {parsed && (
            <div className="mt-4 rounded-xl border border-line-soft bg-fill p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><strong className="block text-[13px] font-medium text-ink-1">{parsed.title}</strong><p className="mt-1 text-xs text-ink-4">{parsed.author || '未知作者'} · {parsed.platform}</p></div>
                <span className="rounded-md bg-accent-soft px-2 py-1 text-[11px] text-accent">解析成功</span>
              </div>
              {parsed.media_kind === 'images' ? (
                <p className="mt-3 text-xs leading-5 text-ink-3">图集原图 {parsed.image_count ?? 0} 张，下载后可逐张查看。</p>
              ) : parsed.available_best ? (
                <p className="mt-3 text-xs text-ink-3">可用最高：{parsed.available_best.width ?? '?'}×{parsed.available_best.height ?? '?'} · {parsed.available_best.format_note || parsed.available_best.vcodec || '格式未知'}</p>
              ) : null}
            </div>
          )}
        </Panel>

        <Panel title="下载进度" extra={<Link to="/tasks" className="text-xs text-ink-4 hover:text-accent">全部任务</Link>} className="min-w-0">
          {tasks.length > 1 && (
            <div className="mb-4 flex gap-2 overflow-x-auto pb-1" aria-label="这次提交的任务">
              {tasks.map((task) => <button key={task.id} type="button" onClick={() => setActiveTaskId(task.id)} className={`max-w-40 flex-none truncate rounded-lg border px-3 py-2 text-xs ${task.id === activeTask?.id ? 'border-accent bg-accent-soft text-accent' : 'border-line-soft text-ink-3'}`}>{task.title}</button>)}
            </div>
          )}
          {activeTask ? (
            <div>
              <div className="flex items-start gap-3">
                <strong className="min-w-0 flex-1 break-words text-[13px] font-medium text-ink-1">{activeTask.title}</strong>
                <StatusBadge status={activeTask.status} />
              </div>
              <div className="mt-4 flex items-center gap-3"><Progress percent={(activeTask.progress || 0) / 100} className="flex-1" status={activeTask.status === 'failed' ? 'error' : 'normal'} /><span className="tnum text-xs text-ink-3">{Math.round(activeTask.progress)}%</span></div>
              {activeTask.status === 'failed' && activeTask.error?.message ? (
                <ProblemAlert className="mt-3" message={activeTask.error.message} action={activeTask.error.action} />
              ) : <p className="mt-3 text-xs leading-5 text-ink-4">{activeTask.logs?.[activeTask.logs.length - 1] || '等待开始。可以离开本页，任务会继续运行。'}</p>}
              {activeTask.result?.video && <Link to={`/videos?q=${encodeURIComponent(activeTask.result.video.title)}`} className="mt-4 inline-block text-xs text-accent">已入库，查看视频 →</Link>}
              {activeTask.result?.media_kind === 'images' && activeTask.result.gallery && (
                <div className="mt-4 border-t border-line-soft pt-4">
                  <p className="text-xs leading-5 text-ink-2">已保存 {activeTask.result.gallery.count} 张原图。</p>
                  <Link to={`/images?q=${encodeURIComponent(activeTask.result.gallery.query)}`} className="mt-1 inline-block text-xs text-accent">查看这组图集 →</Link>
                  <div className="mt-3 grid grid-cols-4 gap-2">{(activeTask.result.images || []).map((image) => <a key={image.id} href={image.download_url} download className="block overflow-hidden rounded-lg border border-line-soft" title={`下载 ${image.title}`}><img src={image.url} alt={image.title} className="aspect-square w-full object-cover" /></a>)}</div>
                </div>
              )}
            </div>
          ) : <EmptyState title="还没有下载任务" desc="提交链接后，这里会显示进度和结果。" />}
        </Panel>
      </div>

      <section className="vh-card mt-5">
        <button type="button" className="flex w-full items-center gap-3 px-5 py-4 text-left" onClick={() => setNotesOpen((open) => !open)} aria-expanded={notesOpen}>
          <span className="min-w-0 flex-1"><strong className="block text-sm font-medium text-ink-1">灵感笔记 <span className="ml-1 text-xs font-normal text-ink-4">{inspirations.length}</span></strong><span className="mt-1 block text-xs text-ink-4">只保存链接和笔记，不下载作者视频。</span></span>
          <CaretDown size={16} className={`text-ink-4 transition-transform ${notesOpen ? 'rotate-180' : ''}`} />
        </button>
        {notesOpen && (
          <div className="grid items-start gap-5 border-t border-line-soft p-5 lg:grid-cols-[minmax(260px,0.7fr)_minmax(0,1.3fr)]">
            <div>
              <Alert type="info">记录值得参考的开头、转场或表达方式，不会进入剪辑。</Alert>
              <div className="mt-3 space-y-3">
                <Input value={inspirationUrl} onChange={setInspirationUrl} placeholder="https://…" aria-label="灵感链接" />
                <TextArea value={note} onChange={setNote} rows={3} placeholder="这个开头或转场为什么值得记？" aria-label="灵感笔记" />
                <Button icon={<LinkIcon size={14} />} onClick={() => void saveInspiration()}>保存笔记</Button>
              </div>
            </div>
            <div className="space-y-2">
              {inspirations.length === 0 ? <p className="py-6 text-center text-xs text-ink-4">还没有笔记。</p> : inspirations.map((item) => (
                <div key={item.id} className="rounded-xl border border-line-soft bg-fill p-3">
                  <div className="flex items-start gap-2"><a href={item.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 break-all text-xs text-accent">{item.url}</a><Button size="sm" variant="text" icon={<Trash size={12} />} onClick={() => void deleteInspiration(item.id).then(loadInspirations).catch((error) => toast.error(errorMessage(error)))}>删除</Button></div>
                  {item.note && <p className="mt-2 text-xs leading-5 text-ink-3">{item.note}</p>}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
