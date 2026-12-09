import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowClockwise,
  Check,
  Copy,
  DownloadSimple,
  Export,
  FloppyDisk,
  Package,
  StopCircle,
} from '@phosphor-icons/react'
import {
  cancelJob,
  errorMessage,
  fetchJob,
  fetchVideos,
  reburnDouyinShort,
  retryDouyinProduce,
  saveDouyinToLibrary,
  type CaptionPolicy,
  type ChenzeReviewCandidate,
  type DouyinShort,
  type EditJob,
  type SourceCaptions,
  type Video,
} from '../api'
import {
  STUDIO_STEPS,
  clock,
  copyBlock,
  downloadFile,
  framingLabel,
  isOriginalFrame,
  layoutName,
  previewAspect,
  studioStepFill,
  studioStepIndex,
  taskSourceTitle,
} from '../features/edit/studio'
import { Alert, Button, Input, Progress, Tabs, Tag, toast } from '../ui'
import { WorkbenchLayout } from '../components/WorkbenchLayout'
import { usePolling } from '../hooks/usePolling'

const CHENZE_REVIEW: Record<string, string> = {
  NO_FIT: '放不进时长 NO_FIT',
  context_required: '缺语境 context_required',
  pending: '待复核 pending',
}

function reviewLabel(status: string) {
  return CHENZE_REVIEW[status] || status
}

function ReviewRow({ item }: { item: ChenzeReviewCandidate }) {
  const notes = item.rights_notes || []
  return (
    <li className="rounded-xl border border-line-soft bg-fill p-3 space-y-1">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <Tag color="orange">{reviewLabel(item.status)}</Tag>
        <span className="tnum text-ink-3">{clock(item.start)}–{clock(item.end)}</span>
        {item.preview && <Tag color="blue">可预览</Tag>}
        {item.fit_label && <Tag color="gray">{item.fit_label}</Tag>}
      </div>
      <p className="text-xs text-ink-2">{item.reason}</p>
      {item.text && <p className="text-[11px] text-ink-3">{item.text}</p>}
      {notes.map((note) => <p key={note} className="text-[11px] text-ink-4">{note}</p>)}
    </li>
  )
}

function ChenzePanel({ job }: { job: EditJob }) {
  const info = job.result?.chenze
  const requested = Boolean(job.input?.chenze_style || info?.requested)
  if (!requested) return null
  const running = job.status === 'pending' || job.status === 'running'
  const reviews = info?.review_candidates || []
  const appliedRules = info?.applied_rule_ids || []
  let headline = '已选择陈泽剪辑方式'
  let detail = '正在自动整理事件单元。'
  if (!running && info?.applied) {
    headline = '已自动跑完陈泽剪辑流程'
    detail = '按事件单元挑选候选。个人风格尚未人工验收，下面都不是定稿。'
  } else if (!running && info && info.applied === false) {
    headline = '没有按陈泽本人剪辑'
    detail = info.identity?.reason || '账号没有对上已核本人，所以没有套用本人风格。'
  } else if (!running && !info) {
    detail = '这次没有留下陈泽流程结果。'
  }
  return (
    <section aria-label="陈泽剪辑方式" className="space-y-2.5 rounded-xl border border-line-soft bg-fill p-3.5">
      <div>
        <h3 className="text-[13px] font-semibold text-ink-1">{headline}</h3>
        <p className="mt-1 text-xs leading-relaxed text-ink-3">{detail}</p>
      </div>
      {info?.applied && (
        <p className="text-[11px] text-ink-4">
          知识包 {info.pack_id || 'v1'} · {info.column || '通用保真'}
          {appliedRules.length ? ` · 已执行规则 ${appliedRules.join('、')}` : ' · 没有自动启用风格规则'}
          {info.publication_approved ? '' : ' · 未批准发布'}
        </p>
      )}
      {reviews.length > 0 && (
        <ul className="space-y-2">
          {reviews.map((item) => (
            <ReviewRow key={`${item.status}-${item.start}-${item.end}-${item.reason}`} item={item} />
          ))}
        </ul>
      )}
    </section>
  )
}

const CAPTION_CHOICES: Array<{ id: SourceCaptions; title: string }> = [
  { id: 'unknown', title: '还不确定' },
  { id: 'burned_in', title: '原片已有字幕' },
  { id: 'none', title: '不加字幕' },
  { id: 'transcribe', title: '烧录转写字幕' },
]

const CAPTION_NOTES: Record<SourceCaptions, string> = {
  unknown: '还没确认原片有没有字幕。保存后仍只保留草稿，不烧进画面。',
  burned_in: '已标明原片自带字幕。保存后不会再烧一层转写，也不会改原画面像素。',
  none: '已标明不要另加字幕。保存后转写仍可下载，不会烧进画面。',
  transcribe: '保存后会把核对过的口播字幕烧进画面。',
}

function selectionNote(job: EditJob, active: DouyinShort): string {
  const limit = job.result?.clip_limit
  const actual = active.duration || active.end - active.start
  const lines = []
  if (limit?.mode === 'cap' && limit.seconds) {
    lines.push(`上限 ${limit.seconds} 秒，这条实际 ${clock(actual)}。`)
  } else if (limit?.note) {
    lines.push(limit.note)
  }
  const why = (active.reason || active.hook || '').trim()
  if (job.result?.source === 'llm' && why) lines.push(`模型选段理由（未核对）：${why}`)
  else if (why) lines.push(`选段说明：${why}`)
  else lines.push('未附带选段理由。')
  if (active.end_basis === 'quiet') lines.push('切点停在句后静音里，未带入下一句。')
  else if (active.end_basis === 'boundary') lines.push('下一句紧接开始，切点停在句间边界。')
  else if (active.end_basis === 'timestamp') lines.push('切点停在识别时间戳位置。')
  return lines.join(' ')
}

function chosenCaptionMode(job: EditJob): SourceCaptions | 'legacy' {
  const value = job.result?.caption_policy?.source_captions || job.input?.source_captions
  if (value === 'unknown' || value === 'burned_in' || value === 'none' || value === 'transcribe' || value === 'legacy') {
    return value
  }
  return 'legacy'
}

function cueIsReviewed(cue: { confirmed?: boolean; review_state?: string }) {
  return Boolean(cue.confirmed || cue.review_state === 'reviewed')
}

function shortHasUnverifiedSpeech(short: DouyinShort | null) {
  const cues = short?.quote_cues || []
  if (cues.length) return cues.some((cue) => !cueIsReviewed(cue))
  return Boolean(short?.asr_cues?.length)
}

function TextReview({
  job,
  active,
  onUpdated,
}: {
  job: EditJob
  active: DouyinShort | null
  onUpdated: (short: DouyinShort, policy?: CaptionPolicy) => void
}) {
  const status = job.result?.text_enhance
  const enabled = Boolean(job.input?.text_enhance?.enabled || status?.enabled)
  const storedMode = chosenCaptionMode(job)
  const [cues, setCues] = useState(active?.quote_cues || [])
  const [title, setTitle] = useState(active?.title_text || '')
  const [mode, setMode] = useState<SourceCaptions | 'legacy'>(storedMode)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setCues(active?.quote_cues || [])
    setTitle(active?.title_text || '')
  }, [active?.index, active?.quote_cues, active?.title_text])

  useEffect(() => {
    setMode(storedMode)
  }, [storedMode, job.id])

  const hasDraft = Boolean(active?.quote_cues?.length || active?.asr_cues?.length)
  if (!enabled && !hasDraft && storedMode === 'legacy' && !job.result?.caption_policy && !job.result?.asr) {
    return <p className="studio-empty">当前成片没有可校对的转写字幕稿。</p>
  }

  const effectNames: Record<string, string> = {
    captions: '口播字幕',
    title: '旁注',
    fade: '画面淡入淡出',
    emphasis_fade: '字的淡入淡出',
    emphasis_pop: '字的弹出',
  }
  const effects = (status?.applied_effects || active?.text_effects || []).map((name) => effectNames[name] || name)
  const asrText = (active?.asr_cues || []).map((cue) => cue.text).join('\n')
  const editedText = cues.map((cue) => cue.text).join('\n')
  const showDraft = Boolean(asrText) && asrText !== editedText
  const willBurn = mode === 'transcribe' || (mode === 'legacy' && (!enabled || Boolean(job.input?.text_enhance?.captions ?? true)))

  async function reburn() {
    if (!active || busy) return
    setBusy(true)
    try {
      const saved = await reburnDouyinShort(
        job.id,
        active.index,
        cues.map((cue) => ({ start: Number(cue.start), end: Number(cue.end), text: cue.text })),
        enabled ? title : undefined,
        mode === 'legacy' ? undefined : mode,
      )
      onUpdated(saved.short, saved.caption_policy)
      toast.success(saved.caption_policy?.burns_transcript ? '已按校对字幕重新烧录' : '已保存校对，未烧进画面')
    } catch (cause) {
      toast.error(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-label="原片字幕和转写" className="space-y-3">
      <div className="rounded-xl border border-line-soft bg-fill p-3 text-xs leading-relaxed text-ink-3">
        <strong className="block text-ink-1">
          {active?.captions_burned ? '已烧录口播字幕' : '未额外烧录口播字幕'}
          {effects.length ? ` · ${effects.join('、')}` : ''}
        </strong>
        <p className="mt-1">{mode === 'legacy' ? (job.result?.caption_policy?.note || '沿用旧字幕策略。') : CAPTION_NOTES[mode]}</p>
        {job.result?.asr?.note && <p className="mt-1 text-[11px] text-ink-4">{job.result.asr.note}</p>}
      </div>

      <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="核对时的原片字幕">
        {CAPTION_CHOICES.map((item) => {
          const on = mode === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setMode(item.id)}
              className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                on
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-line-soft bg-fill text-ink-3 hover:border-line hover:text-ink-1'
              }`}
            >
              {item.title}
            </button>
          )
        })}
      </div>

      {active && (
        <div className="space-y-2.5">
          {enabled && (
            <div>
              <span className="mb-1 block text-[11px] text-ink-3">旁注（编辑说明）</span>
              <Input value={title} maxLength={40} onChange={setTitle} />
            </div>
          )}
          {showDraft && (
            <p className="rounded-lg bg-fill p-2 text-[11px] text-ink-4">原始草稿：{asrText}</p>
          )}
          {cues.map((cue, index) => (
            <div key={`${active.index}-${index}`} className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-ink-4">
                <span className="tnum">
                  {Number(cue.start).toFixed(1)}–{Number(cue.end).toFixed(1)}s
                </span>
                <span className={cueIsReviewed(cue) ? 'text-success' : 'text-warning'}>
                  {cueIsReviewed(cue) ? '已核对' : '未核对草稿'}
                </span>
              </div>
              <Input
                value={cue.text}
                onChange={(val) => {
                  const next = cues.slice()
                  next[index] = { ...cue, text: val }
                  setCues(next)
                }}
              />
            </div>
          ))}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="primary" loading={busy} onClick={() => void reburn()}>
              {willBurn ? '按校对字幕重新烧录' : '保存校对（不烧画面）'}
            </Button>
            {active.srt_url && (
              <Button size="sm" variant="ghost" icon={<DownloadSimple size={13} />} onClick={() => downloadFile(active.srt_url || '')}>
                下载 SRT
              </Button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

export default function DouyinProducePage() {
  const { jobId = '' } = useParams()
  const navigate = useNavigate()
  const [job, setJob] = useState<EditJob | null>(null)
  const [videos, setVideos] = useState<Video[]>([])
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<number | null>(null)
  const [saving, setSaving] = useState<number | 'export' | null>(null)
  const [sideTab, setSideTab] = useState<'copy' | 'captions' | 'details'>('copy')
  const videoRef = useRef<HTMLVideoElement>(null)

  const load = useCallback(async () => {
    if (!jobId) return
    try {
      const next = await fetchJob(jobId)
      setJob(next)
      setError('')
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }, [jobId])

  useEffect(() => {
    void load()
    void fetchVideos().then(setVideos).catch(() => setVideos([]))
  }, [load])

  const isRunning = job?.status === 'pending' || job?.status === 'running'
  usePolling(load, 2000, { enabled: Boolean(jobId && isRunning) })

  const shorts = useMemo(() => job?.result?.shorts ?? [], [job])
  const running = Boolean(isRunning)
  const active = shorts.find((short) => short.index === picked) || shorts[0] || null
  const activeIdx = shorts.findIndex((short) => short.index === active?.index)
  const step = studioStepIndex(job?.stage, job?.status)
  const layout = active?.layout || job?.result?.layout || job?.input?.layout
  const nativePreview = isOriginalFrame(active) || layout === 'original'
  const activeRatio = nativePreview ? previewAspect(active?.width, active?.height) : undefined
  const sourceTitle = job
    ? taskSourceTitle({ title: job.label, input: job.input, result: job.result }, videos)
    : '成片审片台'

  const copyText = useCallback(async (short: DouyinShort) => {
    try {
      await navigator.clipboard.writeText(copyBlock(short))
      toast.success('文案已复制')
    } catch {
      toast.error('复制失败，请手动选择文案')
    }
  }, [])

  // 键盘快捷键：↑/↓ 切换成片，Space 播放/暂停，C 复制当前成片文案
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (event.key === 'ArrowUp' && activeIdx > 0) {
        event.preventDefault()
        setPicked(shorts[activeIdx - 1].index)
      } else if (event.key === 'ArrowDown' && activeIdx >= 0 && activeIdx < shorts.length - 1) {
        event.preventDefault()
        setPicked(shorts[activeIdx + 1].index)
      } else if (event.key === ' ' && videoRef.current) {
        event.preventDefault()
        if (videoRef.current.paused) void videoRef.current.play()
        else videoRef.current.pause()
      } else if (event.key.toLowerCase() === 'c' && !event.metaKey && !event.ctrlKey && active) {
        void copyText(active)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, activeIdx, shorts, copyText])

  async function cancel() {
    if (!job) return
    try {
      setJob(await cancelJob(job.id))
      toast.success('已取消生成')
    } catch (cause) {
      toast.error(errorMessage(cause))
    }
  }

  async function retry() {
    if (!job) return
    try {
      const next = await retryDouyinProduce(job.id)
      toast.success('已按同一条原片重新生成')
      navigate(`/edit/douyin/${next.id}`)
    } catch (cause) {
      toast.error(errorMessage(cause))
    }
  }

  async function save(indexes: number[], thenExport = false) {
    if (!job) return
    setSaving(thenExport ? 'export' : indexes[0] ?? null)
    try {
      const saved = await saveDouyinToLibrary(job.id, indexes)
      if (saved.warnings?.length) toast.error(saved.warnings[0])
      else toast.success(thenExport ? '已入库，去封面与导出' : '已放入素材库')
      setJob((current) => current?.result ? {
        ...current,
        result: { ...current.result, shorts: saved.shorts },
      } : current)
      const videoId = saved.videos?.[0]?.id
      if (thenExport && videoId) navigate(`/export?video=${videoId}`)
    } catch (cause) {
      toast.error(errorMessage(cause))
    } finally {
      setSaving(null)
    }
  }

  const statusLine = !job
    ? '正在读取…'
    : job.status === 'success'
      ? `已生成 ${shorts.length} 条成片`
      : job.status === 'partial'
        ? `已生成 ${shorts.length} 条（部分片段未成功）`
        : job.status === 'failed'
          ? '生成失败'
          : job.status === 'cancelled'
            ? '已取消'
            : (job.label || '处理中…')

  return (
    <WorkbenchLayout
      title={sourceTitle}
      subtitle={`${layoutName(layout)} · ${statusLine}`}
      back={[
        { to: '/edit', label: '智能剪辑' },
        { to: '/tasks', label: '任务列表' },
      ]}
      extra={(
        <div className="flex items-center gap-2">
          {job && running && (
            <>
              <span className="tnum font-display text-lg font-semibold text-accent">
                {Math.round(job.progress || 0)}%
              </span>
              <Button size="sm" variant="ghost" icon={<StopCircle size={14} />} onClick={() => void cancel()}>
                取消
              </Button>
            </>
          )}
          {job && !running && (job.status === 'failed' || job.status === 'cancelled') && (
            <Button size="sm" variant="primary" icon={<ArrowClockwise size={14} />} onClick={() => void retry()}>
              重新生成
            </Button>
          )}
        </div>
      )}
      banner={(
        <div className="space-y-2">
          {error && <Alert type="error">{error}</Alert>}
          {job && (
            <div className="grid grid-cols-4 gap-2 rounded-xl border border-line-soft bg-surface px-3 py-2">
              {STUDIO_STEPS.map((item, index) => {
                const fill = studioStepFill(index, step, job.progress || 0, job.status)
                const done = index < step || job.status === 'success'
                const now = index === step && running
                return (
                  <div key={item.id} className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={done || now ? 'font-medium text-ink-1' : 'text-ink-4'}>
                        {index + 1}. {item.label}
                      </span>
                      {now && <span className="tnum text-accent">{Math.round(fill)}%</span>}
                    </div>
                    <Progress percent={fill / 100} status={done ? 'success' : 'normal'} />
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
      listLabel="成片列表"
      listCount={shorts.length}
      sideLabel="文案与导出"
      player
      list={(
        <div className="space-y-1.5">
          {running && shorts.length > 0 && (
            <p className="rounded-lg bg-accent-soft/40 px-2.5 py-1.5 text-[11px] text-accent">
              已完成的成片可先审看，其余仍在渲染…
            </p>
          )}
          {shorts.length === 0 ? (
            <p className="studio-empty">
              {running ? '成片会在此逐条出现…' : job ? '本次没有可预览的成片。' : '正在读取…'}
            </p>
          ) : (
            <div className="space-y-1" role="listbox" aria-label="成片">
              {shorts.map((short) => {
                const on = short.index === active?.index
                return (
                  <button
                    key={short.index}
                    type="button"
                    role="option"
                    aria-selected={on}
                    className={`stage-clip ${on ? 'is-on' : ''}`}
                    onClick={() => setPicked(short.index)}
                  >
                    <span
                      className={`stage-thumb ${isOriginalFrame(short) ? '' : 'is-tall'}`}
                      style={isOriginalFrame(short) ? { aspectRatio: previewAspect(short.width, short.height) } : undefined}
                    >
                      {short.cover_url ? <img src={short.cover_url} alt="" /> : <b className="tnum">{short.index}</b>}
                    </span>
                    <span className="stage-clip-text">
                      <strong>{short.title || `成片 ${short.index}`}</strong>
                      <em>
                        <span className="tnum">{clock(short.duration || short.end - short.start)}</span>
                        {typeof short.score === 'number' && short.score > 0 ? ` · ${short.score}分` : ''}
                        {short.video_id ? ' · 已入库' : ''}
                      </em>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
      canvas={
        active ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3">
            <div className="flex min-h-0 flex-1 items-center justify-center">
              <div
                className="relative max-h-full overflow-hidden rounded-2xl border border-white/15 bg-black shadow-pop"
                style={{
                  aspectRatio: nativePreview ? (activeRatio || '16 / 9') : '9 / 16',
                  height: 'min(100%, 620px)',
                }}
              >
                {active.file_url ? (
                  <video
                    ref={videoRef}
                    key={`${active.index}-${active.file_url}`}
                    src={active.file_url}
                    poster={active.cover_url || undefined}
                    controls
                    playsInline
                    preload="metadata"
                    className="h-full w-full object-contain"
                  />
                ) : (
                  active.cover_url && <img src={active.cover_url} alt={active.title} className="h-full w-full object-contain" />
                )}
              </div>
            </div>
            <div className="hidden items-center gap-4 text-[11px] text-white/50 sm:flex">
              <span><kbd>Space</kbd> 播放/暂停</span>
              <span><kbd>↑</kbd> <kbd>↓</kbd> 切换成片</span>
              <span><kbd>C</kbd> 复制文案</span>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 text-center text-white/70">
            {running && job ? (
              <>
                <div className="tnum font-display text-5xl font-semibold text-white">
                  {Math.round(job.progress || 0)}<span className="text-xl text-white/50">%</span>
                </div>
                <p className="text-sm" aria-live="polite">{job.label || '正在处理…'}</p>
              </>
            ) : (
              <p className="max-w-sm text-sm text-white/60">
                {job?.status === 'cancelled'
                  ? '本次生成已取消。'
                  : '本次未生成可预览成片。可换一条口播更集中的原片，或调整时长上限后重试。'}
              </p>
            )}
          </div>
        )
      }
      side={(
        <div className="space-y-4">
          {job?.error?.message && (
            <Alert type="error">
              {job.error.message}{job.error.action ? ` ${job.error.action}` : ''}
            </Alert>
          )}
          {(job?.result?.warnings || []).slice(0, 2).map((warning) => (
            <Alert key={warning} type="warning">{warning}</Alert>
          ))}

          <Tabs
            full
            size="sm"
            value={sideTab}
            onChange={setSideTab}
            options={[
              { value: 'copy', label: '文案与封面' },
              { value: 'captions', label: '字幕核对' },
              { value: 'details', label: '细节与复核' },
            ]}
          />

          {sideTab === 'copy' && (
            active && job ? (
              <div className="space-y-3.5">
                <div>
                  <h2 className="text-[15px] font-semibold leading-snug text-ink-1">{active.title}</h2>
                  {shortHasUnverifiedSpeech(active) && (
                    <p className="mt-1 text-[11px] text-warning">标题与口播来自未核对转写，发布前请核对。</p>
                  )}
                </div>

                {(active.hashtags || []).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {(active.hashtags || []).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(tag)
                          toast.success(`已复制 ${tag}`)
                        }}
                        className="rounded-md bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent hover:bg-accent-soft/80"
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                )}

                {active.description && (
                  <p className="rounded-xl border border-line-soft bg-fill p-3 text-xs leading-relaxed text-ink-2">
                    {active.description}
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  <Tag color="gray">{clock(active.duration || active.end - active.start)}</Tag>
                  {typeof active.score === 'number' && active.score > 0 && <Tag color="green">评分 {active.score}</Tag>}
                  <Tag color="blue">{framingLabel(active)}</Tag>
                  <Tag color={active.captions_burned ? 'accent' : 'gray'}>
                    {active.captions_burned ? '已烧字幕' : '未烧字幕'}
                  </Tag>
                </div>

                {active.cover_url && (
                  <div className="overflow-hidden rounded-xl border border-line-soft bg-fill">
                    <div className="flex items-center justify-between border-b border-line-soft px-3 py-2 text-xs text-ink-3">
                      <span>自动封面</span>
                      <Button size="sm" variant="text" icon={<DownloadSimple size={13} />} onClick={() => downloadFile(active.cover_url || '')}>
                        下载封面
                      </Button>
                    </div>
                    <div className="flex justify-center bg-black/50 p-3">
                      <img
                        src={active.cover_url}
                        alt="封面"
                        className="max-h-48 rounded-lg object-contain"
                      />
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="studio-empty">成片准备好后，标题、话题、封面和下载操作会出现在这里。</p>
            )
          )}

          {sideTab === 'captions' && job && (
            <TextReview
              job={job}
              active={active}
              onUpdated={(short, policy) => {
                setJob((current) => {
                  if (!current?.result?.shorts) return current
                  return {
                    ...current,
                    input: policy && policy.source_captions !== 'legacy'
                      ? { ...current.input, source_captions: policy.source_captions }
                      : current.input,
                    result: {
                      ...current.result,
                      caption_policy: policy || current.result.caption_policy,
                      shorts: current.result.shorts.map((item) => item.index === short.index ? { ...item, ...short } : item),
                    },
                  }
                })
              }}
            />
          )}

          {sideTab === 'details' && job && (
            <div className="space-y-3">
              {active && (
                <div className="rounded-xl border border-line-soft bg-fill p-3 text-xs leading-relaxed text-ink-2">
                  <strong className="mb-1 block text-ink-1">选段与切点说明</strong>
                  <p className="text-ink-3">{selectionNote(job, active)}</p>
                </div>
              )}
              {(active?.asr_cues || []).length > 0 && (
                <div className="rounded-xl border border-line-soft bg-fill p-3">
                  <strong className="mb-2 block text-xs text-ink-1">口播时间轴（未核对）</strong>
                  <ol className="max-h-48 space-y-1.5 overflow-y-auto text-[11px] text-ink-3">
                    {(active?.asr_cues || []).map((cue, index) => (
                      <li key={`${cue.start}-${index}`}>
                        <span className="tnum mr-1.5 text-ink-4">{clock(cue.start)}–{clock(cue.end)}</span>
                        {cue.text}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              <ChenzePanel job={job} />
              {(job.logs || []).length > 0 && (
                <div className="log-box max-h-40">{(job.logs || []).slice(-10).join('\n')}</div>
              )}
            </div>
          )}
        </div>
      )}
      sideFooter={active && job ? (
        <div className="space-y-2">
          <div className="flex gap-2">
            <Button
              full
              variant="primary"
              icon={<DownloadSimple size={15} />}
              disabled={!active.file_url}
              onClick={() => downloadFile(`${active.file_url}?download=1`)}
            >
              下载视频
            </Button>
            <Button variant="secondary" icon={<Copy size={15} />} onClick={() => void copyText(active)}>
              复制文案
            </Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap gap-1.5">
              {active.kit_url && (
                <Button size="sm" variant="ghost" icon={<Package size={13} />} onClick={() => downloadFile(active.kit_url || '')}>
                  发布包
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                icon={active.video_id ? <Check size={13} /> : <FloppyDisk size={13} />}
                disabled={Boolean(active.video_id) || saving === active.index || running}
                onClick={() => void save([active.index])}
              >
                {active.video_id ? '已入库' : saving === active.index ? '入库中…' : '入库'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<Export size={13} />}
                disabled={saving === 'export' || running}
                onClick={() => void save([active.index], true)}
              >
                封面与导出
              </Button>
            </div>
            {job.result?.pack_url && (
              <Button size="sm" variant="text" onClick={() => downloadFile(job.result?.pack_url || '')}>
                下载全部
              </Button>
            )}
          </div>
        </div>
      ) : undefined}
    />
  )
}
