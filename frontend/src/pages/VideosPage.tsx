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
import { SourcePlayer, WorkbenchLayout } from '../components/WorkbenchLayout'
import {
  Button,
  Checkbox,
  Dropzone,
  EmptyState,
  Input,
  Modal,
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

/** 截取快捷区间（秒） */
const TRIM_PRESETS = [15, 30, 60]

export default function VideosPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [videos, setVideos] = useState<Video[]>([])
  const [loading, setLoading] = useState(true)
  const [hasData, setHasData] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [activeId, setActiveId] = useState<number | null>(null)

  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 搜索 / 筛选 / 排序（命令面板可带 ?q= 预填搜索）
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '')
  const [sourceFilter, setSourceFilter] = useState('all')
  const [sortBy, setSortBy] = useState<SortKey>('newest')

  // SPA 内从命令面板跳到 /videos?q= 时组件不重挂载，需监听参数变化
  useEffect(() => {
    const q = searchParams.get('q')
    if (q !== null) setSearch(q)
  }, [searchParams])

  // 多选
  const [selecting, setSelecting] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())

  // 重命名
  const [renaming, setRenaming] = useState<Video | null>(null)
  const [reading, setReading] = useState<Video | null>(null)
  const [renameTitle, setRenameTitle] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)

  // 截取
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
    } catch (e) {
      setLoadError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const handleUpload = async (file: File) => {
    setUploading(true)
    setUploadProgress(0)
    try {
      // 文件名（去掉扩展名）作为默认标题
      const title = file.name.replace(/\.[^.]+$/, '')
      const v = await uploadVideo(file, title, setUploadProgress)
      toast.success(`已上传「${v.title}」`)
      await load()
    } catch (e) {
      toast.error(`上传失败：${errorMessage(e)}`)
    } finally {
      setUploading(false)
    }
  }

  const handleDelete = async (video: Video) => {
    const ok = await confirmDialog({
      title: '确认删除',
      content: `确定要删除「${video.title}」吗？此操作不可恢复。`,
      okText: '确认删除',
      cancelText: '取消',
      danger: true,
    })
    if (!ok) return
    try {
      await deleteVideo(video.id)
      toast.success('已删除')
      await load()
    } catch (e) {
      toast.error(`删除失败：${errorMessage(e)}`)
    }
  }

  // ================= 多选 =================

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
    const targets = videos.filter((v) => selectedIds.has(v.id))
    if (targets.length === 0) return
    const ok = await confirmDialog({
      title: '批量删除',
      content: `将删除 ${targets.length} 个视频及其封面，不可恢复。`,
      okText: '确认删除',
      cancelText: '取消',
      danger: true,
    })
    if (!ok) return
    const results = await Promise.allSettled(targets.map((v) => deleteVideo(v.id)))
    const succeeded = results.filter((r) => r.status === 'fulfilled').length
    const failed = results.length - succeeded
    if (failed === 0) toast.success(`已删除 ${succeeded} 个视频`)
    else if (succeeded === 0) toast.error(`删除失败：${failed} 个视频未能删除`)
    else toast.warning(`已删除 ${succeeded} 个，失败 ${failed} 个`)
    exitSelecting()
    await load()
  }

  // ================= 重命名 / 下载 =================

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
      // 本地更新，不必整表刷新
      setVideos((prev) => prev.map((v) => (v.id === updated.id ? { ...v, title: updated.title } : v)))
      toast.success('已重命名')
      setRenaming(null)
    } catch (e) {
      toast.error(`重命名失败：${errorMessage(e)}`)
    } finally {
      setRenameSaving(false)
    }
  }

  const handleDownload = (video: Video) => {
    const a = document.createElement('a')
    a.href = video.file_url
    a.download = `${video.title}.mp4`
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  // ================= 截取 =================

  // ================= AI 智能剪辑 =================

  const handleAiEdit = (video: Video) => {
    navigate('/edit', { state: { videoIds: [video.id] } })
  }

  const openTrim = (video: Video) => {
    setTrimTarget(video)
    setTrimStart('0')
    setTrimEnd(video.duration != null ? String(Math.round(video.duration * 10) / 10) : '')
  }

  const trimDuration = trimTarget?.duration ?? null
  const trimStartNum = parseFloat(trimStart)
  const trimEndNum = parseFloat(trimEnd)

  // 校验：0 ≤ start < end ≤ duration（duration 未知时不校验上限）
  let trimError = ''
  if (trimTarget) {
    if (Number.isNaN(trimStartNum) || Number.isNaN(trimEndNum)) trimError = '请输入有效的秒数'
    else if (trimStartNum < 0) trimError = '开始时间不能小于 0'
    else if (trimDuration != null && trimEndNum > trimDuration)
      trimError = `结束时间不能超过视频时长（${formatDuration(trimDuration)}）`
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
    } catch (e) {
      toast.error(`截取失败：${errorMessage(e)}`)
    } finally {
      setTrimming(false)
    }
  }

  // ================= 派生数据 =================

  const totalSize = useMemo(() => videos.reduce((sum, v) => sum + v.size, 0), [videos])

  // 来源筛选选项：按列表中实际出现的 source_platform 动态生成
  const sourceOptions = useMemo(() => {
    const keys = Array.from(new Set(videos.map((v) => v.source_platform ?? 'local')))
    return [{ value: 'all', label: '全部' }, ...keys.map((k) => ({ value: k, label: platformLabel(k) }))]
  }, [videos])

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase()
    const list = videos.filter((v) => {
      const searchable = [
        v.title,
        v.analysis?.summary,
        ...(v.analysis?.people ?? []),
        ...(v.analysis?.scenes ?? []),
        ...(v.analysis?.emotion_tags ?? []),
      ].filter(Boolean).join(' ').toLowerCase()
      if (kw && !searchable.includes(kw)) return false
      if (sourceFilter !== 'all' && (v.source_platform ?? 'local') !== sourceFilter) return false
      return true
    })
    const sorted = [...list]
    switch (sortBy) {
      case 'oldest':
        sorted.sort((a, b) => a.created_at.localeCompare(b.created_at))
        break
      case 'largest':
        sorted.sort((a, b) => b.size - a.size)
        break
      case 'longest':
        sorted.sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0))
        break
      default:
        sorted.sort((a, b) => b.created_at.localeCompare(a.created_at))
    }
    return sorted
  }, [videos, search, sourceFilter, sortBy])

  const allChecked = filtered.length > 0 && filtered.every((v) => selectedIds.has(v.id))
  const someChecked = filtered.some((v) => selectedIds.has(v.id))

  const toggleSelectAll = () => {
    setSelectedIds(allChecked ? new Set() : new Set(filtered.map((v) => v.id)))
  }

  const active = filtered.find((video) => video.id === activeId) || filtered[0] || null

  return (
    <>
    <WorkbenchLayout
      title="视频素材库"
      subtitle={`共 ${videos.length} 个视频 · 总大小 ${formatSize(totalSize)}`}
      listLabel="视频"
      listCount={filtered.length}
      player={Boolean(active?.file_url)}
      extra={
        <>
          <Link to="/library/import"><Button variant="ghost">导入向导</Button></Link>
          <Button variant="primary" icon={<Plus size={15} weight="bold" />} loading={uploading} onClick={() => fileInputRef.current?.click()}>上传视频</Button>
        </>
      }
      banner={<RequestState error={loadError} hasData={hasData} loading={loading} onRetry={load} />}
      list={(
        <div className="stage-stack">
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e: ChangeEvent<HTMLInputElement>) => {
              const f = e.target.files?.[0]
              if (f) handleUpload(f)
              e.target.value = ''
            }}
          />
          {selecting ? (
            <div className="stage-stack">
              <span className="text-sm text-ink-2">已选 <span className="tnum">{selectedIds.size}</span> 项</span>
              <Checkbox checked={allChecked} indeterminate={!allChecked && someChecked} onChange={toggleSelectAll} label="全选当前列表" />
            </div>
          ) : (
            <div className="stage-stack">
              <Input allowClear prefix={<MagnifyingGlass size={15} />} placeholder="搜索标题…" value={search} onChange={setSearch} />
              <Select value={sourceFilter} onChange={setSourceFilter} options={sourceOptions} />
              <Select value={sortBy} onChange={(v: string) => setSortBy(v as SortKey)} options={SORT_OPTIONS} />
              <span className="text-xs text-ink-4">共 {filtered.length} / {videos.length} 条</span>
            </div>
          )}
          {loading && !hasData ? (
            <p className="studio-empty">正在读取素材库</p>
          ) : !hasData ? null : filtered.length === 0 ? (
            <p className="studio-empty">{videos.length === 0 ? '还没有视频' : '没有匹配的视频'}</p>
          ) : (
            <div role="listbox" aria-label="视频">
              {filtered.map((video) => {
                const on = video.id === active?.id
                return (
                  <button
                    key={video.id}
                    type="button"
                    role="option"
                    aria-selected={on}
                    className={`stage-clip ${on ? 'is-on' : ''}`}
                    onClick={() => {
                      setActiveId(video.id)
                      if (selecting) toggleSelect(video)
                    }}
                  >
                    {selecting && <span className={`stage-thumb ${selectedIds.has(video.id) ? 'is-on' : ''}`} aria-hidden="true">{selectedIds.has(video.id) ? '✓' : ''}</span>}
                    <span className="stage-thumb is-native">
                      {video.cover_url ? <img src={video.cover_url} alt="" /> : <b>{video.title.slice(0, 1)}</b>}
                    </span>
                    <span className="stage-clip-text">
                      <strong>{video.title}</strong>
                      <em>{formatDuration(video.duration)} · {formatSize(video.size)}</em>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
      canvas={active?.file_url ? (
        <SourcePlayer src={active.file_url} poster={active.cover_url} width={active.width} height={active.height} />
      ) : (
        <div className="stage-stack">
          <EmptyState
            icon={<VideoCamera size={26} />}
            title={videos.length === 0 ? '还没有视频' : '没有可播放的视频'}
            desc="用导入向导上传原片，或从链接下载。入库后可以剪辑和导出。"
            action={
              <>
                <Link to="/library/import"><Button variant="primary" icon={<Plus size={15} />}>导入素材</Button></Link>
                <Link to="/download"><Button icon={<DownloadSimple size={15} />}>去下载</Button></Link>
              </>
            }
          />
          <Dropzone accept="video/*" uploading={uploading} progress={uploadProgress} tip="支持本地高清原片，上传后自动生成素材卡" onFile={handleUpload} />
        </div>
      )}
      side={active ? (
        <div className="stage-stack">
          <div className="studio-copy">
            <h2>{active.title}</h2>
            <p className="studio-fine">{platformLabel(active.source_platform)} · {formatDuration(active.duration)} · {formatSize(active.size)}</p>
            {(active.quality_score != null || active.analysis?.summary || active.analysis_status === 'running' || active.analysis_status === 'success' || active.analysis_status === 'partial') && (
              <p className="studio-fine">
                {active.quality_score != null && <span className="mr-2 text-accent">质量 {Math.round(active.quality_score)}</span>}
                {active.analysis_status === 'running' ? '正在生成内容分析文档…' : active.analysis?.summary}
              </p>
            )}
            <div className="studio-actions">
              <Button variant="primary" icon={<FilmSlate size={15} />} onClick={() => handleAiEdit(active)}>智能剪辑</Button>
              <div className="studio-action-row">
                <Button size="sm" icon={<Scissors size={15} />} onClick={() => openTrim(active)}>截取</Button>
                <Button size="sm" icon={<Gif size={15} />} onClick={() => navigate(`/motion?video=${active.id}`)}>转动图</Button>
                <Button size="sm" onClick={() => navigate('/export', { state: { videoId: active.id } })}>封面与导出</Button>
              </div>
              <div className="studio-action-row">
                <Button size="sm" variant="ghost" onClick={() => openRename(active)}>重命名</Button>
                <Button size="sm" variant="ghost" icon={<DownloadSimple size={15} />} onClick={() => handleDownload(active)}>下载</Button>
                {(active.analysis_status === 'success' || active.analysis_status === 'partial') && (
                  <Button size="sm" variant="ghost" onClick={() => setReading(active)}>阅读分析文档</Button>
                )}
              </div>
              <Button size="sm" variant="danger" onClick={() => void handleDelete(active)}>删除</Button>
            </div>
          </div>
          <Dropzone accept="video/*" uploading={uploading} progress={uploadProgress} tip="拖到这里上传另一条原片" onFile={handleUpload} />
          {selecting ? (
            <div className="studio-action-row">
              <Button variant="danger" size="sm" disabled={selectedIds.size === 0} onClick={handleBatchDelete}>批量删除</Button>
              <Button size="sm" icon={<FilmSlate size={15} />} disabled={selectedIds.size < 2} onClick={() => navigate('/edit/new', { state: { videoIds: filtered.filter((v) => selectedIds.has(v.id)).map((v) => v.id) } })}>拼接所选</Button>
              <Button size="sm" onClick={exitSelecting}>退出多选</Button>
            </div>
          ) : (
            <Button icon={<Checks size={15} />} onClick={() => setSelecting(true)}>多选</Button>
          )}
        </div>
      ) : (
        <p className="studio-empty">选中一条视频后，剪辑、截取、导出和下载会出现在这里。也可以把原片拖到中间上传。</p>
      )}
    />

      {/* 截取弹窗 */}
      <Modal
        open={!!trimTarget}
        onClose={() => setTrimTarget(null)}
        title={`截取片段${trimTarget ? ` · ${trimTarget.title}` : ''}`}
        width={640}
        footer={
          <div className="flex w-full flex-col items-end gap-1.5">
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setTrimTarget(null)}>
                取消
              </Button>
              <Button
                variant="primary"
                icon={<Scissors size={15} />}
                loading={trimming}
                disabled={!trimValid}
                onClick={submitTrim}
              >
                开始截取
              </Button>
            </div>
            {trimError && <p className="m-0 text-xs text-danger">{trimError}</p>}
          </div>
        }
      >
        {trimTarget && (
          <>
            <video
              src={trimTarget.file_url}
              controls
              className="max-h-[40vh] w-full rounded-lg bg-black"
            />
            <div className="mt-3 text-xs text-ink-3">
              共 <span className="tnum">{formatDuration(trimDuration)}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <div className="w-[140px]">
                <div className="mb-1 text-xs text-ink-3">开始（秒）</div>
                <Input
                  type="number"
                  step={0.5}
                  min={0}
                  value={trimStart}
                  onChange={setTrimStart}
                  placeholder="0"
                />
              </div>
              <div className="w-[140px]">
                <div className="mb-1 text-xs text-ink-3">结束（秒）</div>
                <Input
                  type="number"
                  step={0.5}
                  min={0}
                  value={trimEnd}
                  onChange={setTrimEnd}
                  placeholder={trimDuration != null ? String(trimDuration) : '结束秒数'}
                />
              </div>
              <div className="flex gap-2">
                {TRIM_PRESETS.map((s) => (
                  <Button key={s} size="sm" onClick={() => applyTrimPreset(s)}>
                    前 {s}s
                  </Button>
                ))}
              </div>
            </div>
          </>
        )}
      </Modal>

      {/* 重命名弹窗 */}
      <Modal
        open={!!renaming}
        onClose={() => setRenaming(null)}
        title="重命名视频"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenaming(null)}>
              取消
            </Button>
            <Button variant="primary" loading={renameSaving} onClick={submitRename}>
              保存
            </Button>
          </>
        }
      >
        <Input
          value={renameTitle}
          onChange={setRenameTitle}
          maxLength={120}
          placeholder="请输入视频标题"
          autoFocus
          suffix={<span className="tnum text-xs">{renameTitle.length}/120</span>}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => {
            if (e.key === 'Enter') submitRename()
          }}
        />
      </Modal>
      <AnalysisDocument videoId={reading?.id ?? null} title={reading?.title} onClose={() => setReading(null)} />
    </>
  )
}
