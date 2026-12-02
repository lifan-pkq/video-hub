import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Broadcast, StopCircle, Trash } from '@phosphor-icons/react'
import {
  createRecording,
  deleteRecording,
  errorDetail,
  errorMessage,
  fetchRecordings,
  formatDuration,
  formatElapsed,
  formatSize,
  formatTime,
  fpsLabel,
  platformLabel,
  qualityLabel,
  stopRecording,
  FPS_OPTIONS,
  QUALITY_OPTIONS,
  type ChenzeOptions,
  type Problem,
  type Recording,
} from '../api'
import { Button, EmptyState, Input, Modal, PageHeader, Panel, ProblemAlert, Select, Switch, confirmDialog, toast } from '../ui'
import RequestState from '../ui/RequestState'
import StatusBadge from '../components/StatusBadge'
import AnalysisDocument from '../components/AnalysisDocument'

const CHENZE_COLUMNS: Array<{ id: '' | '综艺' | '评审' | '游戏' | '通用保真'; title: string }> = [
  { id: '', title: '自动识别栏目' },
  { id: '综艺', title: '综艺' },
  { id: '评审', title: '评审' },
  { id: '游戏', title: '游戏' },
  { id: '通用保真', title: '通用保真' },
]

function ingestText(record: Recording): string {
  if (record.status === 'recording') {
    return record.starting
      ? '正在连接直播流，连上后开始计时。停止后收成一条视频入库'
      : '录制中。中断时已写出的内容仍可恢复，停止后收成一条视频'
  }
  if (record.video_id) {
    if (record.analysis_status === 'running' || !record.document_ready) return '已入库为一条视频，内容分析文档生成中'
    if (record.analysis_status === 'failed') return '已入库为一条视频。内容分析没有完成，已录的视频还在'
    return '已入库为一条视频，可以阅读内容分析文档'
  }
  if (record.status === 'failed') return '没有入库。已经写出的捕获会保留，方便之后恢复'
  if (record.status === 'stopped' || record.status === 'completed') return '已停止，没有可入库的媒体'
  return ''
}

export default function RecordPage() {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [quality, setQuality] = useState('best')
  const [fps, setFps] = useState(0)
  const [chenzeStyle, setChenzeStyle] = useState(false)
  const [chenzeName, setChenzeName] = useState('')
  const [chenzeId, setChenzeId] = useState('')
  const [chenzeHome, setChenzeHome] = useState('')
  const [chenzeColumn, setChenzeColumn] = useState<'' | '综艺' | '评审' | '游戏' | '通用保真'>('')
  const [records, setRecords] = useState<Recording[]>([])
  const [loading, setLoading] = useState(true)
  const [hasData, setHasData] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [starting, setStarting] = useState(false)
  const [previewing, setPreviewing] = useState<Recording | null>(null)
  const [reading, setReading] = useState<Recording | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setRecords(await fetchRecordings())
      setHasData(true)
      setLoadError(null)
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])
  const active = records.some((record) => (
    record.status === 'recording' ||
    (Boolean(record.video_id) && !record.document_ready && record.analysis_status !== 'failed')
  ))
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => void load(), 3000)
    return () => window.clearInterval(timer)
  }, [active, load])

  const start = async () => {
    const target = url.trim()
    if (!target) {
      setProblem({ code: 'url_missing', message: '还没有填写直播地址。', action: '粘贴直播间、m3u8 或 flv 链接后再开始。' })
      return
    }
    if (!QUALITY_OPTIONS.some((item) => item.value === quality)) {
      setProblem({ code: 'quality_invalid', message: '画质档位不合法。', action: '请选择原画、高清、标清或流畅。' })
      return
    }
    if (!FPS_OPTIONS.some((item) => item.value === fps)) {
      setProblem({ code: 'fps_invalid', message: '帧率不合法。', action: '请选择原始帧率、24、30 或 60。' })
      return
    }
    setStarting(true)
    setProblem(null)
    try {
      const chenze: ChenzeOptions | undefined = chenzeStyle
        ? {
            display_name: chenzeName.trim(),
            douyin_id: chenzeId.trim(),
            homepage_url: chenzeHome.trim(),
            column: chenzeColumn,
          }
        : undefined
      const record = await createRecording(target, title.trim(), quality, fps, chenzeStyle, chenze)
      setRecords((current) => [record, ...current.filter((item) => item.id !== record.id)])
      setUrl('')
      setHasData(true)
      toast.success('已开始录制。停止后会把整场收成一条视频')
    } catch (error) {
      setProblem(errorDetail(error))
    } finally {
      setStarting(false)
    }
  }

  const stop = async (record: Recording) => {
    if (!await confirmDialog({ title: '停止录制', content: '停止后会把已经录到的内容收成一条视频并入库，同时开始生成质量分和内容分析文档。手动停止也会保留已录内容。', okText: '停止并入库' })) return
    try {
      await stopRecording(record.id)
      toast.success('已停止，正在把整场收成一条视频')
      await load()
    } catch (error) {
      toast.error('停止失败：' + errorMessage(error))
    }
  }

  const remove = async (record: Recording) => {
    if (!await confirmDialog({ title: '删除录制记录', content: '只删除这条记录，不删除已经入库的那一条视频。', danger: true, okText: '删除记录' })) return
    try {
      await deleteRecording(record.id, false)
      await load()
    } catch (error) {
      toast.error('删除失败：' + errorMessage(error))
    }
  }

  const selected = records.find((record) => record.id === selectedId) || records.find((record) => record.status === 'recording') || records[0] || null
  const watchUrl = selected?.status === 'recording'
    ? `/api/recordings/${selected.id}/preview`
    : selected?.video_id
      ? `/api/videos/${selected.video_id}/file`
      : ''

  return (
    <>
      <PageHeader title="直播录制" desc="手动开始、手动停止。停止后整场视频入库，并生成内容分析文档。" extra={<Button variant="ghost" loading={loading} onClick={() => void load()}>刷新</Button>} />
      <RequestState error={loadError} hasData={hasData} loading={loading} onRetry={load} className="mb-4" />

      <Panel title="新建录制" className="mb-5">
        <div className="grid gap-4 md:grid-cols-2">
          <label className="field-label md:col-span-2">直播间 / m3u8 / flv 链接<Input value={url} onChange={setUrl} placeholder="https://…" /></label>
          <label className="field-label">录制标题（可选）<Input value={title} onChange={setTitle} placeholder="便于之后在素材库查找" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="field-label">画质<Select value={quality} onChange={setQuality} options={QUALITY_OPTIONS} /></label>
            <label className="field-label">帧率<Select value={String(fps)} onChange={(value) => setFps(Number(value))} options={FPS_OPTIONS.map((item) => ({ value: String(item.value), label: item.label }))} /></label>
          </div>
        </div>
        <details className="form-disclosure mt-4">
          <summary><span>陈泽剪辑方式</span><small>{chenzeStyle ? '已启用' : '可选，仅用于后续剪辑预选'}</small></summary>
          <div className="form-disclosure-body">
            <div className="flex items-start gap-3"><Switch checked={chenzeStyle} onChange={setChenzeStyle} label="使用陈泽剪辑方式" /><p className="text-xs leading-5 text-ink-3">不改变直播捕获。账号信息需与已核本人账号一致。</p></div>
            {chenzeStyle && <div className="grid gap-3 sm:grid-cols-2"><Input value={chenzeName} onChange={setChenzeName} placeholder="展示名，例如 陈泽-" /><Input value={chenzeId} onChange={setChenzeId} placeholder="抖音号，必须带尾点 9896719." /><Input className="sm:col-span-2" value={chenzeHome} onChange={setChenzeHome} placeholder="已核本人主页链接" /><Select value={chenzeColumn} onChange={(value) => setChenzeColumn(value as '' | '综艺' | '评审' | '游戏' | '通用保真')} options={CHENZE_COLUMNS.map((item) => ({ value: item.id, label: item.title }))} /></div>}
          </div>
        </details>
        {problem && <ProblemAlert className="mt-4" message={problem.message} action={problem.action} />}
        <div className="mt-5 flex justify-end"><Button variant="primary" icon={<Broadcast size={16} />} loading={starting} onClick={() => void start()}>开始录制</Button></div>
      </Panel>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(250px,320px)_minmax(0,1fr)]">
        <Panel title="录制记录" extra={<span className="text-xs text-ink-4">{records.length}</span>} pad="sm">
          {records.length === 0 ? <p className="py-8 text-center text-xs text-ink-4">还没有录制记录。</p> : <div className="space-y-2">{records.map((record) => (
            <button key={record.id} type="button" className={`task-list-item ${record.id === selected?.id ? 'is-on' : ''}`} onClick={() => setSelectedId(record.id)}>
              <span className="min-w-0 flex-1"><strong className="block truncate text-[13px] font-medium text-ink-1">{record.title || '未命名录制'}</strong><span className="mt-1 block text-[11px] text-ink-4">{record.status === 'recording' ? `已录 ${formatElapsed(record.elapsed)}` : formatDuration(record.duration)}</span></span><StatusBadge status={record.status} />
            </button>
          ))}</div>}
        </Panel>

        <Panel title={selected?.title || '预览与操作'}>
          {watchUrl ? <video key={watchUrl} src={watchUrl} controls playsInline className="max-h-[56vh] w-full rounded-xl bg-black object-contain" /> : <EmptyState icon={<Broadcast size={26} />} title={records.length === 0 ? '还没有可预览的录制' : '这条还不能预览'} desc="正在录制和已经入库的记录可以在这里播放。" />}
          {selected && (
            <div className="mt-5 border-t border-line-soft pt-4">
              <div className="flex flex-wrap items-center gap-2"><StatusBadge status={selected.status} /><span className="text-xs text-ink-4">{platformLabel(selected.platform)} · {qualityLabel(selected.quality)} · {fpsLabel(selected.fps)} · {formatSize(selected.size)}</span></div>
              <p className="mt-2 text-xs text-ink-4">{formatTime(selected.created_at)} · {ingestText(selected)}</p>
              <div className="mt-4 flex flex-wrap gap-2">
                {selected.status === 'recording' && <Button size="sm" onClick={() => setPreviewing(selected)}>边录边看</Button>}
                {selected.status === 'recording' && <Button size="sm" variant="danger" icon={<StopCircle size={14} />} onClick={() => void stop(selected)}>停止录制</Button>}
                {selected.video_id ? <Link to={`/videos?q=${encodeURIComponent(selected.title)}`}><Button size="sm" variant="ghost">打开素材</Button></Link> : null}
                {selected.video_id ? <Link to="/edit" state={{ videoIds: [selected.video_id] }}><Button size="sm" variant="ghost">去剪辑</Button></Link> : null}
                {selected.video_id && selected.document_ready ? <Button size="sm" variant="ghost" onClick={() => setReading(selected)}>阅读分析文档</Button> : null}
                <Button size="sm" variant="text" className="text-danger" icon={<Trash size={13} />} onClick={() => void remove(selected)}>删除记录</Button>
              </div>
              {selected.chenze_style ? <p className="mt-3 text-xs text-ink-4">已记下陈泽剪辑方式</p> : null}
              {selected.error && <ProblemAlert className="mt-3" message={selected.error} action="检查地址是否仍在直播，或换一个画质档位再试。" />}
            </div>
          )}
        </Panel>
      </div>

      <Modal open={!!previewing} onClose={() => setPreviewing(null)} title={previewing?.title || '边录边看'} width={900} fitViewport>{previewing && <video src={`/api/recordings/${previewing.id}/preview`} controls autoPlay className="max-h-[70vh] w-full rounded-lg bg-black" />}</Modal>
      <AnalysisDocument videoId={reading?.video_id ?? null} title={reading?.title} onClose={() => setReading(null)} />
    </>
  )
}
