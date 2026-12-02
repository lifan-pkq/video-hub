import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Checks, DownloadSimple, FilmSlate, Gif, MagnifyingGlass, Plus, Scissors, VideoCamera } from '@phosphor-icons/react'
import {
  deleteVideo,
  errorMessage,
  fetchVideos,
  formatDuration,
  formatSize,
  platformLabel,
  renameVideo,
  trimVideo,
  uploadVideo,
  type Video,
} from '../api'
import AnalysisDocument from '../components/AnalysisDocument'
import RequestState from '../ui/RequestState'
import {
  Button,
  Checkbox,
  Dropzone,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Select,
  confirmDialog,
  toast,
} from '../ui'

type SortKey = 'newest' | 'oldest' | 'largest' | 'longest'

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'newest', label: '最新优先' },
  { value: 'oldest', label: '最旧优先' },
  { value: 'largest', label: '最大文件' },
  { value: 'longest', label: '最长时长' },
]

const TRIM_PRESETS = [15, 30, 60]

export default function VideosPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [videos, setVideos] = useState<Video[]>([])
  const [loading, setLoading] = useState(true)
  const [hasData, setHasData] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [previewFailedId, setPreviewFailedId] = useState<number | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [sortBy, setSortBy] = useState<SortKey>('newest')
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [renaming, setRenaming] = useState<Video | null>(null)
  const [reading, setReading] = useState<Video | null>(null)
  const [renameTitle, setRenameTitle] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)
  const [trimTarget, setTrimTarget] = useState<Video | null>(null)
  const [trimStart, setTrimStart] = useState('0')
  const [trimEnd, setTrimEnd] = useState('')
  const [trimming, setTrimming] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setVideos(await fetchVideos())
      setHasData(true)
      setLoadError(null)
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    const query = searchParams.get('q')
    if (query !== null) setSearch(query)
  }, [searchParams])

  const handleUpload = async (file: File) => {
    setUploading(true)
    setUploadProgress(0)
    try {
      const title = file.name.replace(/\.[^.]+$/, '')
      const video = await uploadVideo(file, title, setUploadProgress)
      toast.success(`已上传「${video.title}」`)
      await load()
    } catch (error) {
      toast.error(`上传失败：${errorMessage(error)}`)
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (video: Video) => {
    const ok = await confirmDialog({
      title: '删除视频？',
      content: `将永久删除「${video.title}」及其封面，此操作不可恢复。`,
      okText: '删除视频',
      danger: true,
    })
    if (!ok) return
    try {
      await deleteVideo(video.id)
      toast.success('视频已删除')
      setActiveId(null)
      await load()
    } catch (error) {
      toast.error(`删除失败：${errorMessage(error)}`)
    }
  }

  const exitSelecting = () => {
    setSelecting(false)
    setSelectedIds(new Set())
  }

  const toggleSelect = (video: Video) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(video.id)) next.delete(video.id)
      else next.add(video.id)
      return next
    })
  }

  const handleBatchDelete = async () => {
    const targets = videos.filter((video) => selectedIds.has(video.id))
    if (!targets.length) return
    const ok = await confirmDialog({
      title: `删除 ${targets.length} 个视频？`,
      content: '将同时删除这些视频及其封面，此操作不可恢复。',
      okText: '全部删除',
      danger: true,
    })
    if (!ok) return
    const results = await Promise.allSettled(targets.map((video) => deleteVideo(video.id)))
    const succeeded = results.filter((result) => result.status === 'fulfilled').length
    const failed = results.length - succeeded
    if (failed === 0) toast.success(`已删除 ${succeeded} 个视频`)
    else if (succeeded === 0) toast.error(`删除失败：${failed} 个视频未能删除`)
    else toast.warning(`已删除 ${succeeded} 个，失败 ${failed} 个`)
    exitSelecting()
    await load()
  }

  const openRename = (video: Video) => {
    setActiveId(null)
    setRenaming(video)
    setRenameTitle(video.title)
  }

  const submitRename = async () => {
    if (!renaming) return
    const title = renameTitle.trim()
    if (!title) {
      toast.warning('标题不能为空')
      return
    }
    setRenameSaving(true)
    try {
      const updated = await renameVideo(renaming.id, title)
      setVideos((prev) => prev.map((video) => video.id === updated.id ? { ...video, title: updated.title } : video))
      toast.success('已重命名')
      setRenaming(null)
    } catch (error) {
      toast.error(`重命名失败：${errorMessage(error)}`)
    } finally {
      setRenameSaving(false)
    }
  }

  const handleDownload = (video: Video) => {
    const anchor = document.createElement('a')
    anchor.href = video.file_url
    anchor.download = `${video.title}.mp4`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  }

  const handleAiEdit = (video: Video) => {
    navigate('/edit', { state: { videoIds: [video.id] } })
  }

  const openTrim = (video: Video) => {
    setActiveId(null)
    setTrimTarget(video)
    setTrimStart('0')
    setTrimEnd(video.duration != null ? String(Math.round(video.duration * 10) / 10) : '')
  }

  const trimDuration = trimTarget?.duration ?? null
  const trimStartNum = parseFloat(trimStart)
  const trimEndNum = parseFloat(trimEnd)
  let trimError = ''
  if (trimTarget) {
    if (Number.isNaN(trimStartNum) || Number.isNaN(trimEndNum)) trimError = '请输入有效的秒数'
    else if (trimStartNum < 0) trimError = '开始时间不能小于 0'
    else if (trimDuration != null && trimEndNum > trimDuration) trimError = `结束时间不能超过视频时长（${formatDuration(trimDuration)}）`
    else if (trimStartNum >= trimEndNum) trimError = '开始时间必须小于结束时间'
  }
  const trimValid = !!trimTarget && trimError === ''

  const applyTrimPreset = (seconds: number) => {
    setTrimStart('0')
    setTrimEnd(String(trimDuration != null ? Math.min(seconds, Math.round(trimDuration * 10) / 10) : seconds))
  }

  const submitTrim = async () => {
    if (!trimTarget || !trimValid) return
    setTrimming(true)
    try {
      await trimVideo(trimTarget.id, trimStartNum, trimEndNum)
      toast.success('已生成截取片段')
      setTrimTarget(null)
      await load()
    } catch (error) {
      toast.error(`截取失败：${errorMessage(error)}`)
    } finally {
      setTrimming(false)
    }
  }

  const totalSize = useMemo(() => videos.reduce((sum, video) => sum + video.size, 0), [videos])
  const sourceOptions = useMemo(() => {
    const keys = Array.from(new Set(videos.map((video) => video.source_platform ?? 'local')))
    return [{ value: 'all', label: '全部来源' }, ...keys.map((key) => ({ value: key, label: platformLabel(key) }))]
  }, [videos])

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    const list = videos.filter((video) => {
      const searchable = [
        video.title,
        video.analysis?.summary,
        ...(video.analysis?.people ?? []),
        ...(video.analysis?.scenes ?? []),
        ...(video.analysis?.emotion_tags ?? []),
      ].filter(Boolean).join(' ').toLowerCase()
      if (keyword && !searchable.includes(keyword)) return false
      if (sourceFilter !== 'all' && (video.source_platform ?? 'local') !== sourceFilter) return false
      return true
    })
    const sorted = [...list]
    switch (sortBy) {
      case 'oldest': sorted.sort((a, b) => a.created_at.localeCompare(b.created_at)); break
      case 'largest': sorted.sort((a, b) => b.size - a.size); break
      case 'longest': sorted.sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0)); break
      default: sorted.sort((a, b) => b.created_at.localeCompare(a.created_at))
    }
    return sorted
  }, [videos, search, sourceFilter, sortBy])

  const allChecked = filtered.length > 0 && filtered.every((video) => selectedIds.has(video.id))
  const someChecked = filtered.some((video) => selectedIds.has(video.id))
  const toggleSelectAll = () => setSelectedIds(allChecked ? new Set() : new Set(filtered.map((video) => video.id)))
  const active = filtered.find((video) => video.id === activeId) || null
  const hasFilters = Boolean(search || sourceFilter !== 'all' || sortBy !== 'newest')
  const clearFilters = () => {
    setSearch('')
    setSourceFilter('all')
    setSortBy('newest')
  }

  return (
    <>
      <PageHeader
        title="视频素材库"
        desc={`${videos.length} 个视频 · ${formatSize(totalSize)}。选择素材后可预览、剪辑或导出。`}
        extra={(
          <>
            {videos.length > 0 && !selecting && <Button variant="ghost" icon={<Checks size={16} />} onClick={() => setSelecting(true)}>多选</Button>}
            <Link to="/library/import"><Button variant="ghost">导入向导</Button></Link>
            <Button variant="primary" icon={<Plus size={16} />} loading={uploading} onClick={() => fileInputRef.current?.click()}>上传视频</Button>
          </>
        )}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          const file = event.target.files?.[0]
          if (file) void handleUpload(file)
          event.target.value = ''
        }}
      />

      <RequestState error={loadError} hasData={hasData} loading={loading} onRetry={load} className="mb-4" />

      {selecting ? (
        <div className="selection-bar">
          <Checkbox checked={allChecked} indeterminate={!allChecked && someChecked} onChange={toggleSelectAll} label={`已选 ${selectedIds.size} 项`} />
          <span className="hidden text-xs text-ink-4 sm:inline">点击卡片切换选择</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={exitSelecting}>退出多选</Button>
            <Button size="sm" icon={<FilmSlate size={14} />} disabled={selectedIds.size < 2} onClick={() => navigate('/edit/new', { state: { videoIds: filtered.filter((video) => selectedIds.has(video.id)).map((video) => video.id) } })}>拼接所选</Button>
            <Button size="sm" variant="danger" disabled={!selectedIds.size} onClick={() => void handleBatchDelete()}>删除</Button>
          </div>
        </div>
      ) : videos.length > 0 ? (
        <div className="filter-bar">
          <Input className="min-w-[200px] flex-1" allowClear prefix={<MagnifyingGlass size={16} />} placeholder="搜索标题、人物或内容" aria-label="搜索视频" value={search} onChange={setSearch} />
          <Select className="w-full sm:w-36" value={sourceFilter} onChange={setSourceFilter} options={sourceOptions} placeholder="来源" />
          <Select className="w-full sm:w-36" value={sortBy} onChange={(value) => setSortBy(value as SortKey)} options={SORT_OPTIONS} placeholder="排序" />
          <span className="self-center whitespace-nowrap text-xs text-ink-4">{filtered.length} / {videos.length}</span>
        </div>
      ) : null}

      {uploading && <div className="mb-5"><Dropzone accept="video/*" uploading progress={uploadProgress} tip="正在上传并生成素材卡" onFile={handleUpload} /></div>}

      {loading && !hasData ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="skeleton aspect-video" />)}</div>
      ) : filtered.length ? (
        <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label="视频素材">
          {filtered.map((video) => {
            const checked = selectedIds.has(video.id)
            return (
              <button
                key={video.id}
                type="button"
                aria-pressed={selecting ? checked : undefined}
                aria-label={selecting ? `${checked ? '取消选择' : '选择'} ${video.title}` : `预览 ${video.title}`}
                className={`asset-card text-left ${selecting && checked ? 'is-selected' : ''}`}
                onClick={() => {
                  if (selecting) toggleSelect(video)
                  else {
                    setPreviewFailedId(null)
                    setActiveId(video.id)
                  }
                }}
              >
                <span className="asset-thumb aspect-video">
                  <VideoCamera className="asset-fallback" size={30} />
                  {video.cover_url && <img src={video.cover_url} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none' }} />}
                  <span className="timecode">{formatDuration(video.duration)}</span>
                  {video.quality_score != null && <span className="absolute left-2 top-2 rounded-md bg-black/60 px-1.5 py-1 text-[10px] text-white">质量 {Math.round(video.quality_score)}</span>}
                  {selecting && <span className={`asset-check ${checked ? 'is-on' : ''}`}>{checked && <Checks size={15} weight="bold" />}</span>}
                </span>
                <span className="block px-1 pb-1 pt-3">
                  <strong className="block truncate text-[13px] font-medium text-ink-1">{video.title}</strong>
                  <span className="mt-1 block truncate text-[11px] text-ink-4">{platformLabel(video.source_platform)} · {formatSize(video.size)}</span>
                </span>
              </button>
            )
          })}
        </div>
      ) : (
        <div className="vh-card">
          <EmptyState
            icon={<VideoCamera size={27} />}
            title={videos.length === 0 ? '从第一条视频开始' : '没有匹配的视频'}
            desc={videos.length === 0 ? '上传本地高清原片，或从分享链接下载。' : '换个关键词，或清空当前筛选。'}
            action={videos.length === 0 ? <Link to="/download"><Button icon={<DownloadSimple size={15} />}>从链接下载</Button></Link> : <Button variant="ghost" onClick={clearFilters} disabled={!hasFilters}>清空筛选</Button>}
          />
          {videos.length === 0 && <div className="mx-auto max-w-xl px-5 pb-6"><Dropzone accept="video/*" uploading={uploading} progress={uploadProgress} tip="支持常见视频格式，上传后自动生成素材卡" onFile={handleUpload} /></div>}
        </div>
      )}

      <Modal
        open={!!active}
        onClose={() => setActiveId(null)}
        title={active?.title ?? '视频预览'}
        width={1000}
        fitViewport
        footer={active ? <><Button variant="ghost" onClick={() => setActiveId(null)}>关闭</Button><Button variant="primary" icon={<FilmSlate size={15} />} onClick={() => handleAiEdit(active)}>智能剪辑</Button></> : undefined}
      >
        {active && (
          <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.5fr)_minmax(230px,0.65fr)]">
            {previewFailedId === active.id ? (
              <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl bg-fill px-6 text-center">
                <VideoCamera size={32} className="text-ink-4" />
                <strong className="mt-4 text-sm font-medium text-ink-1">无法读取视频文件</strong>
                <p className="mt-2 max-w-sm text-xs leading-5 text-ink-3">文件可能已被移动或删除。你仍可以下载原片、查看分析文档，或删除这条失效记录。</p>
              </div>
            ) : (
              <video key={active.file_url} src={active.file_url} poster={active.cover_url || undefined} controls playsInline preload="metadata" onError={() => setPreviewFailedId(active.id)} className="max-h-[62vh] w-full rounded-xl bg-black" />
            )}
            <div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-4">
                <span>{platformLabel(active.source_platform)}</span><span className="tnum">{formatDuration(active.duration)}</span><span>{formatSize(active.size)}</span>
              </div>
              {active.analysis?.summary && <p className="mt-4 text-[13px] leading-6 text-ink-2">{active.analysis.summary}</p>}
              {active.analysis_status === 'running' && <p className="mt-4 text-xs text-accent">正在生成内容分析文档…</p>}
              <div className="mt-5 grid grid-cols-2 gap-2">
                <Button size="sm" onClick={() => navigate('/export', { state: { videoId: active.id } })}>封面与导出</Button>
                <Button size="sm" icon={<Scissors size={14} />} onClick={() => openTrim(active)}>截取片段</Button>
                <Button size="sm" icon={<Gif size={14} />} onClick={() => navigate(`/motion?video=${active.id}`)}>转动图</Button>
                <Button size="sm" icon={<DownloadSimple size={14} />} onClick={() => handleDownload(active)}>下载原片</Button>
                <Button size="sm" variant="ghost" onClick={() => openRename(active)}>重命名</Button>
                {(active.analysis_status === 'success' || active.analysis_status === 'partial') && <Button size="sm" variant="ghost" onClick={() => { setReading(active); setActiveId(null) }}>分析文档</Button>}
              </div>
              <Button size="sm" variant="text" className="mt-3 text-danger" onClick={() => void handleDelete(active)}>删除视频</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!trimTarget}
        onClose={() => setTrimTarget(null)}
        title={`截取片段${trimTarget ? ` · ${trimTarget.title}` : ''}`}
        width={640}
        footer={(
          <div className="flex w-full flex-col items-end gap-1.5">
            <div className="flex gap-2"><Button variant="ghost" onClick={() => setTrimTarget(null)}>取消</Button><Button variant="primary" icon={<Scissors size={15} />} loading={trimming} disabled={!trimValid} onClick={() => void submitTrim()}>开始截取</Button></div>
            {trimError && <p className="m-0 text-xs text-danger">{trimError}</p>}
          </div>
        )}
      >
        {trimTarget && (
          <>
            <video src={trimTarget.file_url} controls className="max-h-[40vh] w-full rounded-lg bg-black" />
            <div className="mt-3 text-xs text-ink-3">共 <span className="tnum">{formatDuration(trimDuration)}</span></div>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="w-[140px]"><span className="mb-1.5 block text-xs text-ink-3">开始（秒）</span><Input type="number" step={0.5} min={0} value={trimStart} onChange={setTrimStart} placeholder="0" /></label>
              <label className="w-[140px]"><span className="mb-1.5 block text-xs text-ink-3">结束（秒）</span><Input type="number" step={0.5} min={0} value={trimEnd} onChange={setTrimEnd} placeholder={trimDuration != null ? String(trimDuration) : '结束秒数'} /></label>
              <div className="flex gap-2">{TRIM_PRESETS.map((seconds) => <Button key={seconds} size="sm" onClick={() => applyTrimPreset(seconds)}>前 {seconds}s</Button>)}</div>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={!!renaming}
        onClose={() => setRenaming(null)}
        title="重命名视频"
        footer={<><Button variant="ghost" onClick={() => setRenaming(null)}>取消</Button><Button variant="primary" loading={renameSaving} onClick={() => void submitRename()}>保存名称</Button></>}
      >
        <Input
          value={renameTitle}
          onChange={setRenameTitle}
          maxLength={120}
          placeholder="请输入视频标题"
          autoFocus
          suffix={<span className="tnum text-xs">{renameTitle.length}/120</span>}
          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') void submitRename() }}
        />
      </Modal>
      <AnalysisDocument videoId={reading?.id ?? null} title={reading?.title} onClose={() => setReading(null)} />
    </>
  )
}
