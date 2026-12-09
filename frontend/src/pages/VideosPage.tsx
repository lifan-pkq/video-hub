import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Checks,
  DownloadSimple,
  FilmSlate,
  Gif,
  MagnifyingGlass,
  Plus,
  Scissors,
  Trash,
  UploadSimple,
  VideoCamera,
} from '@phosphor-icons/react'
import {
  deleteVideo,
  errorMessage,
  fetchVideos,
  formatDuration,
  formatRelative,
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
  Drawer,
  Dropzone,
  EmptyState,
  Input,
  Modal,
  PageHeader,
  Select,
  Tag,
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
  const [draggingOver, setDraggingOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const trimVideoRef = useRef<HTMLVideoElement>(null)

  const [search, setSearch] = useState(() => searchParams.get('q') ?? '')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [qualityOnly, setQualityOnly] = useState(false)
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

  const openTrim = (video: Video) => {
    setTrimTarget(video)
    setTrimStart('0')
    setTrimEnd(video.duration ? String(Math.min(30, Math.round(video.duration * 10) / 10)) : '30')
  }

  const trimDuration = trimTarget?.duration ?? null
  const trimStartValue = Number(trimStart)
  const trimEndValue = Number(trimEnd)
  const trimError = useMemo(() => {
    if (!trimTarget) return ''
    if (!Number.isFinite(trimStartValue) || !Number.isFinite(trimEndValue)) return '请填写有效秒数'
    if (trimStartValue < 0) return '开始时间不能小于 0'
    if (trimEndValue <= trimStartValue) return '结束时间必须大于开始时间'
    if (trimDuration != null && trimEndValue > trimDuration + 0.5) return `结束时间超过视频总长（${formatDuration(trimDuration)}）`
    return ''
  }, [trimTarget, trimStartValue, trimEndValue, trimDuration])
  const trimValid = Boolean(trimTarget) && !trimError

  const applyTrimPreset = (seconds: number) => {
    setTrimStart('0')
    const cap = trimDuration != null ? Math.min(seconds, Math.round(trimDuration * 10) / 10) : seconds
    setTrimEnd(String(cap))
  }

  const markTrimPoint = (edge: 'start' | 'end') => {
    const current = trimVideoRef.current?.currentTime
    if (current == null || !Number.isFinite(current)) return
    const rounded = String(Math.round(current * 10) / 10)
    if (edge === 'start') setTrimStart(rounded)
    else setTrimEnd(rounded)
  }

  const submitTrim = async () => {
    if (!trimTarget || !trimValid) return
    setTrimming(true)
    try {
      const created = await trimVideo(trimTarget.id, trimStartValue, trimEndValue)
      toast.success(`已截取新素材「${created.title}」`)
      setTrimTarget(null)
      await load()
    } catch (error) {
      toast.error(`截取失败：${errorMessage(error)}`)
    } finally {
      setTrimming(false)
    }
  }

  const handleDownload = (video: Video) => {
    const link = document.createElement('a')
    link.href = `/api/videos/${video.id}/download`
    link.download = `${video.title}.mp4`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const handleAiEdit = (video: Video) => {
    setActiveId(null)
    navigate('/edit', { state: { videoIds: [video.id] } })
  }

  const totalSize = useMemo(() => videos.reduce((sum, video) => sum + (video.size || 0), 0), [videos])

  const sourcePills = useMemo(() => {
    const counts = new Map<string, number>()
    videos.forEach((v) => {
      const key = v.source_platform ?? 'local'
      counts.set(key, (counts.get(key) ?? 0) + 1)
    })
    return [
      { key: 'all', label: '全部', count: videos.length },
      ...[...counts.entries()].map(([key, count]) => ({
        key,
        label: platformLabel(key),
        count,
      })),
    ]
  }, [videos])

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    const list = videos.filter((video) => {
      if (keyword) {
        const hay = `${video.title} ${video.analysis?.summary ?? ''} ${video.filename}`.toLowerCase()
        if (!hay.includes(keyword)) return false
      }
      if (sourceFilter !== 'all' && (video.source_platform ?? 'local') !== sourceFilter) return false
      if (qualityOnly && (video.quality_score ?? 0) < 80) return false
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
  }, [videos, search, sourceFilter, qualityOnly, sortBy])

  const activeIndex = useMemo(() => filtered.findIndex((video) => video.id === activeId), [filtered, activeId])
  const active = activeIndex >= 0 ? filtered[activeIndex] : null

  // 检视抽屉打开时支持 ← / → 快速切换上一条/下一条素材
  useEffect(() => {
    if (!active || renaming || trimTarget || reading) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (event.key === 'ArrowLeft' && activeIndex > 0) {
        setPreviewFailedId(null)
        setActiveId(filtered[activeIndex - 1].id)
      } else if (event.key === 'ArrowRight' && activeIndex < filtered.length - 1) {
        setPreviewFailedId(null)
        setActiveId(filtered[activeIndex + 1].id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, activeIndex, filtered, renaming, trimTarget, reading])

  const allChecked = filtered.length > 0 && filtered.every((video) => selectedIds.has(video.id))
  const someChecked = filtered.some((video) => selectedIds.has(video.id))
  const toggleSelectAll = () => setSelectedIds(allChecked ? new Set() : new Set(filtered.map((video) => video.id)))
  const hasFilters = Boolean(search || sourceFilter !== 'all' || qualityOnly || sortBy !== 'newest')
  const clearFilters = () => {
    setSearch('')
    setSourceFilter('all')
    setQualityOnly(false)
    setSortBy('newest')
  }

  return (
    <div
      className={`min-h-[60vh] rounded-2xl transition-colors ${draggingOver ? 'bg-accent-soft/30 ring-2 ring-accent' : ''}`}
      onDragOver={(event) => { event.preventDefault(); setDraggingOver(true) }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDraggingOver(false) }}
      onDrop={(event) => {
        event.preventDefault()
        setDraggingOver(false)
        const file = event.dataTransfer.files?.[0]
        if (file) void handleUpload(file)
      }}
    >
      <PageHeader
        title="视频素材库"
        desc={`${videos.length} 条视频 · ${formatSize(totalSize)}。支持直接拖入视频上传，点击卡片从右侧检视并支持 ← / → 连看。`}
        extra={(
          <>
            {videos.length > 0 && !selecting && (
              <Button variant="ghost" icon={<Checks size={15} />} onClick={() => setSelecting(true)}>
                批量管理
              </Button>
            )}
            <Link to="/library/import"><Button variant="ghost">导入向导</Button></Link>
            <Button variant="primary" icon={<Plus size={15} />} loading={uploading} onClick={() => fileInputRef.current?.click()}>
              上传视频
            </Button>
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

      {draggingOver && (
        <div className="mb-4 flex items-center justify-center gap-2 rounded-xl border border-dashed border-accent bg-accent-soft/40 py-3 text-sm font-medium text-accent">
          <UploadSimple size={18} /> 松开鼠标，直接上传视频到素材库
        </div>
      )}

      <RequestState error={loadError} hasData={hasData} loading={loading} onRetry={load} className="mb-4" />

      {selecting ? (
        <div className="selection-bar">
          <Checkbox checked={allChecked} indeterminate={!allChecked && someChecked} onChange={toggleSelectAll} label={`已选 ${selectedIds.size} 项`} />
          <span className="hidden text-xs text-ink-4 sm:inline">点击卡片切换选择</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button size="sm" variant="ghost" onClick={exitSelecting}>退出多选</Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<FilmSlate size={14} />}
              disabled={selectedIds.size !== 1}
              onClick={() => {
                const only = filtered.find((video) => selectedIds.has(video.id))
                if (only) navigate('/edit', { state: { videoIds: [only.id] } })
              }}
            >
              智能剪辑
            </Button>
            <Button
              size="sm"
              icon={<FilmSlate size={14} />}
              disabled={selectedIds.size < 2}
              onClick={() => navigate('/edit/new', { state: { videoIds: filtered.filter((video) => selectedIds.has(video.id)).map((video) => video.id) } })}
            >
              拼接所选
            </Button>
            <Button size="sm" variant="danger" icon={<Trash size={14} />} disabled={!selectedIds.size} onClick={() => void handleBatchDelete()}>
              删除
            </Button>
          </div>
        </div>
      ) : videos.length > 0 ? (
        <div className="filter-bar flex-col items-stretch gap-2.5 sm:flex-row sm:items-center">
          <Input
            className="min-w-[200px] flex-1"
            allowClear
            prefix={<MagnifyingGlass size={15} />}
            placeholder="搜索标题、AI 摘要或文件名"
            aria-label="搜索视频"
            value={search}
            onChange={setSearch}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {sourcePills.slice(0, 5).map((pill) => {
              const on = sourceFilter === pill.key
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setSourceFilter(pill.key)}
                  className={`h-7 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                    on
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line-soft bg-fill text-ink-3 hover:border-line hover:text-ink-1'
                  }`}
                >
                  {pill.label} <span className="tnum opacity-70">{pill.count}</span>
                </button>
              )
            })}
            <button
              type="button"
              onClick={() => setQualityOnly((v) => !v)}
              className={`h-7 rounded-full border px-2.5 text-xs font-medium transition-colors ${
                qualityOnly
                  ? 'border-success/50 bg-success-soft text-success'
                  : 'border-line-soft bg-fill text-ink-3 hover:border-line hover:text-ink-1'
              }`}
            >
              高质 ≥80
            </button>
          </div>
          <Select className="w-full sm:w-32" value={sortBy} onChange={(value) => setSortBy(value as SortKey)} options={SORT_OPTIONS} placeholder="排序" />
          <span className="tnum self-center whitespace-nowrap text-xs text-ink-4">{filtered.length} / {videos.length}</span>
        </div>
      ) : null}

      {uploading && (
        <div className="mb-5">
          <Dropzone accept="video/*" uploading progress={uploadProgress} tip="正在上传并生成素材卡" onFile={handleUpload} />
        </div>
      )}

      {loading && !hasData ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((item) => <div key={item} className="skeleton aspect-video" />)}
        </div>
      ) : filtered.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" aria-label="视频素材">
          {filtered.map((video) => {
            const checked = selectedIds.has(video.id)
            const isCurrent = activeId === video.id
            return (
              <div
                key={video.id}
                className={`asset-card group relative ${selecting && checked ? 'is-selected' : ''} ${!selecting && isCurrent ? 'border-accent ring-1 ring-accent/50' : ''}`}
              >
                <button
                  type="button"
                  aria-pressed={selecting ? checked : undefined}
                  aria-label={selecting ? `${checked ? '取消选择' : '选择'} ${video.title}` : `预览 ${video.title}`}
                  className="block w-full text-left"
                  onClick={() => {
                    if (selecting) toggleSelect(video)
                    else {
                      setPreviewFailedId(null)
                      setActiveId(video.id)
                    }
                  }}
                >
                  <span className="asset-thumb aspect-video">
                    <VideoCamera className="asset-fallback" size={28} />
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
                    {selecting && (
                      <span className={`asset-check ${checked ? 'is-on' : ''}`}>
                        {checked && <Checks size={13} weight="bold" />}
                      </span>
                    )}
                  </span>
                  <span className="block px-1.5 pb-1 pt-2.5">
                    <strong className="block truncate text-[13px] font-medium text-ink-1 group-hover:text-accent">
                      {video.title}
                    </strong>
                    <span className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-ink-4">
                      <span className="truncate">{platformLabel(video.source_platform)} · {formatSize(video.size)}</span>
                      <span className="shrink-0">{formatRelative(video.created_at)}</span>
                    </span>
                  </span>
                </button>
                {!selecting && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleAiEdit(video) }}
                    className="absolute right-3 top-3 z-20 inline-flex h-7 items-center gap-1 rounded-lg bg-accent px-2 text-[11px] font-medium text-white opacity-0 shadow-card transition-opacity group-hover:opacity-100 focus:opacity-100"
                  >
                    <FilmSlate size={12} /> 剪辑
                  </button>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="vh-card">
          <EmptyState
            icon={<VideoCamera size={27} />}
            title={videos.length === 0 ? '从第一条视频开始' : '没有匹配的视频'}
            desc={videos.length === 0 ? '拖拽本地视频到此处，或从分享链接下载。' : '换个关键词，或清空当前筛选条件。'}
            action={
              videos.length === 0
                ? <Link to="/download"><Button icon={<DownloadSimple size={15} />}>从链接下载</Button></Link>
                : <Button variant="ghost" onClick={clearFilters} disabled={!hasFilters}>清空筛选</Button>
            }
          />
          {videos.length === 0 && (
            <div className="mx-auto max-w-xl px-5 pb-6">
              <Dropzone accept="video/*" uploading={uploading} progress={uploadProgress} tip="支持 MP4 / MOV / MKV / WebM，上传后自动生成素材卡" onFile={handleUpload} />
            </div>
          )}
        </div>
      )}

      {/* 右侧滑出检视抽屉（支持 ← / → 快速切换） */}
      <Drawer
        open={!!active}
        onClose={() => setActiveId(null)}
        title={active?.title ?? '视频详情'}
        subtitle={active ? `${platformLabel(active.source_platform)} · ${formatDuration(active.duration)} · ${formatSize(active.size)}` : undefined}
        width={520}
        extra={active ? (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={activeIndex <= 0}
              onClick={() => { setPreviewFailedId(null); setActiveId(filtered[activeIndex - 1].id) }}
              title="上一条 (←)"
              aria-label="上一条素材"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-line-soft text-ink-3 hover:bg-fill-deep hover:text-ink-1 disabled:opacity-35"
            >
              <ArrowLeft size={14} />
            </button>
            <span className="tnum px-1 text-[11px] text-ink-4">{activeIndex + 1}/{filtered.length}</span>
            <button
              type="button"
              disabled={activeIndex >= filtered.length - 1}
              onClick={() => { setPreviewFailedId(null); setActiveId(filtered[activeIndex + 1].id) }}
              title="下一条 (→)"
              aria-label="下一条素材"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-line-soft text-ink-3 hover:bg-fill-deep hover:text-ink-1 disabled:opacity-35"
            >
              <ArrowRight size={14} />
            </button>
          </div>
        ) : undefined}
        footer={active ? (
          <div className="flex w-full items-center justify-between gap-2">
            <Button size="sm" variant="text" className="text-danger hover:bg-danger-soft hover:text-danger" icon={<Trash size={14} />} onClick={() => void handleDelete(active)}>
              删除
            </Button>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => setActiveId(null)}>关闭</Button>
              <Button size="sm" variant="primary" icon={<FilmSlate size={14} />} onClick={() => handleAiEdit(active)}>
                进入智能剪辑
              </Button>
            </div>
          </div>
        ) : undefined}
      >
        {active && (
          <div className="space-y-4">
            {previewFailedId === active.id ? (
              <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-line-soft bg-fill px-6 text-center">
                <VideoCamera size={30} className="text-ink-4" />
                <strong className="mt-3 text-sm font-medium text-ink-1">无法读取视频文件</strong>
                <p className="mt-1.5 max-w-xs text-xs leading-5 text-ink-3">文件可能已被移动或删除，仍可查看分析文档或删除该记录。</p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-line-soft bg-black">
                <video
                  key={active.file_url}
                  src={active.file_url}
                  poster={active.cover_url || undefined}
                  controls
                  playsInline
                  preload="metadata"
                  onError={() => setPreviewFailedId(active.id)}
                  className="max-h-[340px] w-full object-contain"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              {active.width && active.height && <Tag color="gray">{active.width}×{active.height}</Tag>}
              {active.quality_score != null && (
                <Tag color={active.quality_score >= 80 ? 'green' : 'orange'}>画质 {Math.round(active.quality_score)} 分</Tag>
              )}
              {active.analysis_status === 'running' && <Tag color="accent">AI 理解分析中…</Tag>}
              {(active.analysis_status === 'success' || active.analysis_status === 'partial') && <Tag color="blue">已生成内容文档</Tag>}
            </div>

            {active.analysis?.summary && (
              <div className="rounded-xl border border-line-soft bg-fill p-3.5 text-xs leading-relaxed text-ink-2">
                {active.analysis.summary}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button size="sm" variant="secondary" onClick={() => navigate('/export', { state: { videoId: active.id } })}>
                封面与导出
              </Button>
              <Button size="sm" variant="secondary" icon={<Scissors size={14} />} onClick={() => openTrim(active)}>
                截取片段
              </Button>
              <Button size="sm" variant="secondary" icon={<Gif size={14} />} onClick={() => navigate(`/motion?video=${active.id}`)}>
                视频转动图
              </Button>
              <Button size="sm" variant="secondary" icon={<DownloadSimple size={14} />} onClick={() => handleDownload(active)}>
                下载原片
              </Button>
              <Button size="sm" variant="ghost" onClick={() => openRename(active)}>
                重命名
              </Button>
              {(active.analysis_status === 'success' || active.analysis_status === 'partial') && (
                <Button size="sm" variant="ghost" onClick={() => { setReading(active); setActiveId(null) }}>
                  查看分析文档
                </Button>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* 无损截取弹窗（支持当前播放时间一键打点 In/Out） */}
      <Modal
        open={!!trimTarget}
        onClose={() => setTrimTarget(null)}
        title={`无损截取片段${trimTarget ? ` · ${trimTarget.title}` : ''}`}
        width={680}
        footer={(
          <div className="flex w-full flex-col items-end gap-1.5">
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setTrimTarget(null)}>取消</Button>
              <Button variant="primary" icon={<Scissors size={14} />} loading={trimming} disabled={!trimValid} onClick={() => void submitTrim()}>
                开始截取
              </Button>
            </div>
            {trimError && <p className="m-0 text-xs text-danger">{trimError}</p>}
          </div>
        )}
      >
        {trimTarget && (
          <div className="space-y-3.5">
            <video ref={trimVideoRef} src={trimTarget.file_url} controls className="max-h-[40vh] w-full rounded-xl bg-black" />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
              <span>总时长 <strong className="tnum text-ink-1">{formatDuration(trimDuration)}</strong></span>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => markTrimPoint('start')}>设为起点 (In)</Button>
                <Button size="sm" variant="secondary" onClick={() => markTrimPoint('end')}>设为终点 (Out)</Button>
                {TRIM_PRESETS.map((seconds) => (
                  <Button key={seconds} size="sm" variant="ghost" onClick={() => applyTrimPreset(seconds)}>
                    前 {seconds}s
                  </Button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className="mb-1.5 block text-xs text-ink-3">开始时间（秒）</span>
                <Input type="number" step={0.5} min={0} value={trimStart} onChange={setTrimStart} placeholder="0" />
              </label>
              <label>
                <span className="mb-1.5 block text-xs text-ink-3">结束时间（秒）</span>
                <Input type="number" step={0.5} min={0} value={trimEnd} onChange={setTrimEnd} placeholder={trimDuration != null ? String(trimDuration) : '结束秒数'} />
              </label>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!renaming}
        onClose={() => setRenaming(null)}
        title="重命名视频"
        footer={(
          <>
            <Button variant="ghost" onClick={() => setRenaming(null)}>取消</Button>
            <Button variant="primary" loading={renameSaving} onClick={() => void submitRename()}>保存名称</Button>
          </>
        )}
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
    </div>
  )
}
