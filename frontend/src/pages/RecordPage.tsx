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
import { Button, EmptyState, Input, Modal, ProblemAlert, Select, Switch, confirmDialog, toast } from '../ui'
import { WorkbenchLayout } from '../components/WorkbenchLayout'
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
    <WorkbenchLayout
      title="直播录制"
      subtitle="手动开始、手动停止。整场录成一条视频，停止后入库，并生成可阅读的内容分析文档。这里不会自动监控主播。"
      extra={<Button variant="ghost" loading={loading} onClick={() => void load()}>刷新</Button>}
      listLabel="录制记录"
      listCount={records.length}
      banner={<RequestState error={loadError} hasData={hasData} loading={loading} onRetry={load} />}
      list={records.length === 0 ? (
        <p className="studio-empty">还没有录制。在右侧填写地址后手动开始。</p>
      ) : (
        <div role="listbox" aria-label="录制记录">
          {records.map((record) => (
            <button key={record.id} type="button" className={`stage-clip ${record.id === selected?.id ? 'is-on' : ''}`} onClick={() => setSelectedId(record.id)}>
              <span className="stage-clip-text">
                <strong>{record.title || '未命名录制'}</strong>
                <em>{record.status === 'recording' ? `已录 ${formatElapsed(record.elapsed)}` : formatDuration(record.duration)}</em>
              </span>
              <StatusBadge status={record.status} />
            </button>
          ))}
        </div>
      )}
      canvas={watchUrl ? (
        <video key={watchUrl} src={watchUrl} controls playsInline className="mx-auto max-h-full w-full rounded-xl bg-black object-contain" />
      ) : (
        <EmptyState icon={<Broadcast size={26} />} title={records.length === 0 ? '还没有录制' : '这条还不能预览'} desc="填写直播地址后手动开始。正在录的和已经入库的，会在中间播放。这里不会自动监控主播。" />
      )}
      side={(
        <div className="stage-stack">
          <Input value={url} onChange={setUrl} placeholder="直播间 / m3u8 / flv 链接" />
          <Input value={title} onChange={setTitle} placeholder="录制标题（可选）" />
          <Select value={quality} onChange={setQuality} options={QUALITY_OPTIONS} />
          <Select value={String(fps)} onChange={(value) => setFps(Number(value))} options={FPS_OPTIONS.map((item) => ({ value: String(item.value), label: item.label }))} />
          <Button variant="primary" icon={<Broadcast size={15} />} loading={starting} onClick={() => void start()}>开始录制</Button>
          <div className="flex items-start gap-3">
            <Switch checked={chenzeStyle} onChange={setChenzeStyle} label="使用陈泽剪辑方式" />
            <button type="button" className="bg-transparent p-0 text-left" onClick={() => setChenzeStyle((checked) => !checked)}>
              <p className="text-[13px] text-ink-1">使用陈泽剪辑方式</p>
              <p className="mt-1 text-[12px] text-ink-4">可选，默认关闭。只记在这条录制上，供内容分析文档和之后剪辑预选。不改变直播捕获。账号要对上已核的「陈泽-」、抖音号 9896719.（含尾点）和本人主页，否则不会当成陈泽本人。</p>
            </button>
          </div>
          {chenzeStyle && (
            <div className="grid gap-3">
              <Input value={chenzeName} onChange={setChenzeName} placeholder="展示名，例如 陈泽-" />
              <Input value={chenzeId} onChange={setChenzeId} placeholder="抖音号，必须带尾点 9896719." />
              <Input value={chenzeHome} onChange={setChenzeHome} placeholder="已核本人主页链接" />
              <Select value={chenzeColumn} onChange={(value) => setChenzeColumn(value as '' | '综艺' | '评审' | '游戏' | '通用保真')} options={CHENZE_COLUMNS.map((item) => ({ value: item.id, label: item.title }))} />
            </div>
          )}
          {problem && <ProblemAlert message={problem.message} action={problem.action} />}
          {selected && (
            <div className="stage-stack">
              <p className="studio-fine">{platformLabel(selected.platform)} · {qualityLabel(selected.quality)} · {fpsLabel(selected.fps)} · {formatSize(selected.size)} · {formatTime(selected.created_at)}</p>
              <p className="studio-fine">{ingestText(selected)}</p>
              <div className="studio-action-row">
                {selected.status === 'recording' && <Button size="sm" variant="ghost" onClick={() => setPreviewing(selected)}>边录边看</Button>}
                {selected.status === 'recording' && <Button size="sm" variant="danger" icon={<StopCircle size={14} />} onClick={() => void stop(selected)}>停止</Button>}
                {selected.video_id ? <Link to={`/videos?q=${encodeURIComponent(selected.title)}`} className="text-[12px] text-accent">打开素材</Link> : null}
                {selected.video_id ? <Link to="/edit" state={{ videoIds: [selected.video_id] }} className="text-[12px] text-accent">去剪辑</Link> : null}
                {selected.video_id && selected.document_ready ? <Button size="sm" variant="ghost" onClick={() => setReading(selected)}>阅读分析文档</Button> : null}
                <Button size="sm" variant="text" icon={<Trash size={13} />} onClick={() => void remove(selected)}>删除记录</Button>
              </div>
              {selected.chenze_style ? <p className="studio-fine">已记下陈泽剪辑方式</p> : null}
              {selected.error && <ProblemAlert message={selected.error} action="检查地址是否仍在直播，或换一个画质档位再试。" />}
            </div>
          )}
        </div>
      )}
    />
    <Modal open={!!previewing} onClose={() => setPreviewing(null)} title={previewing?.title || '边录边看'} width={900}>
      {previewing && <video src={`/api/recordings/${previewing.id}/preview`} controls autoPlay className="max-h-[70vh] w-full rounded-lg bg-black" />}
    </Modal>
    <AnalysisDocument videoId={reading?.video_id ?? null} title={reading?.title} onClose={() => setReading(null)} />
    </>
  )
}
