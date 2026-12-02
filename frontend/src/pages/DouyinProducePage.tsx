import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ClockCounterClockwise } from '@phosphor-icons/react'
import {
  cancelJob,
  errorMessage,
  fetchJob,
  retryDouyinProduce,
  reburnDouyinShort,
  fetchVideos,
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
import { toast } from '../ui'

const CHENZE_REVIEW: Record<string, string> = {
  NO_FIT: '放不进时长 NO_FIT',
  context_required: '缺语境 context_required',
  pending: '待复核 pending',
}

function reviewLabel(status: string) {
  return CHENZE_REVIEW[status] || status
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
    <section className="studio-review" aria-label="陈泽剪辑方式">
      <div className="studio-reel-head">
        <div>
          <h2>{headline}</h2>
          <p>{detail}</p>
        </div>
      </div>
      {info?.applied && (
        <p className="studio-fine">
          知识包 {info.pack_id || 'v1'} · {info.column || '通用保真'}
          {appliedRules.length ? ` · 已执行规则 ${appliedRules.join('、')}` : ' · 没有自动启用风格规则'}
          {info.publication_approved ? '' : ' · 未批准发布'}
        </p>
      )}
      {reviews.length > 0 && (
        <ul className="studio-review-list">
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
  { id: 'none', title: '不要另加字幕' },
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
    lines.push(`上限 ${limit.seconds} 秒，这条实际 ${clock(actual)}。上限不是精确时长。`)
  } else if (limit?.note) {
    lines.push(limit.note)
  }
  const why = (active.reason || active.hook || '').trim()
  if (job.result?.source === 'llm' && why) lines.push(`模型原文，未经核对：${why}`)
  else if (why) lines.push(`选段说明：${why}`)
  else lines.push('没有留下可核对的选段理由。')
  if (active.end_basis === 'quiet') lines.push('切点在这句之后的静音里，没有带进下一句。')
  else if (active.end_basis === 'boundary') lines.push('下一句紧接着开始，切点停在它前面。')
  else if (active.end_basis === 'timestamp') lines.push('没有测到更晚的人声，切点停在识别时间。')
  if (active.end_basis || (active.asr_cues || []).length) {
    lines.push('下面的字是识别结果，没有听审，不能当成原话。')
  }
  return lines.join('')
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
  if (!enabled && !hasDraft && storedMode === 'legacy' && !job.result?.caption_policy && !job.result?.asr) return null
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
      const saved = await reburnDouyinShort(job.id, active.index, cues.map((cue) => ({
        start: Number(cue.start),
        end: Number(cue.end),
        text: cue.text,
      })), enabled ? title : undefined, mode === 'legacy' ? undefined : mode)
      onUpdated(saved.short, saved.caption_policy)
      toast.success(saved.caption_policy?.burns_transcript ? '已按校对字幕重新烧录' : '已保存校对，没有烧进画面')
    } catch (cause) {
      toast.error(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="studio-review" aria-label="原片字幕和转写">
      <div className="studio-reel-head">
        <div>
          <h2>原片字幕和转写</h2>
          <p>
            {active?.captions_burned ? '这条成片已经烧进了口播字幕。' : '这条成片没有另烧口播字幕。'}
            {effects.length ? ` 文字效果：${effects.join('、')}。` : ''}
            没经人工保存的转写都是未核对草稿，不能当成原话。解码分数也不能用来判断对错。旁注是编辑说明。原声保留。
          </p>
        </div>
      </div>
      {job.result?.asr?.note && <p className="studio-fine">{job.result.asr.note}</p>}
      <p className="studio-fine">{mode === 'legacy' ? (job.result?.caption_policy?.note || '这条任务沿用旧的字幕处理。') : CAPTION_NOTES[mode]}</p>
      {status?.typography_note && <p className="studio-fine">{status.typography_note}</p>}
      <div className="studio-layouts" role="radiogroup" aria-label="核对时的原片字幕">
        {CAPTION_CHOICES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={mode === item.id}
            className={`studio-layout ${mode === item.id ? 'is-on' : ''}`}
            onClick={() => setMode(item.id)}
          >
            <strong>{item.title}</strong>
          </button>
        ))}
      </div>
      {active && (
        <div className="studio-chenze-fields">
          {enabled && (
            <label className="studio-chenze-wide">
              旁注
              <input value={title} maxLength={40} onChange={(event) => setTitle(event.target.value)} />
            </label>
          )}
          {showDraft && (
            <p className="studio-fine">转写草稿仍保留：{asrText}</p>
          )}
          {cues.map((cue, index) => (
            <label key={`${active.index}-${index}`} className="studio-chenze-wide">
              {`口播 ${Number(cue.start).toFixed(1)}–${Number(cue.end).toFixed(1)} 秒`}
              {cueIsReviewed(cue)
                ? ' · 已核对'
                : ' · 未核对，不能当成原话'}
              {!cueIsReviewed(cue) && cue.low_confidence
                ? ` · 解码分数偏低${cue.review_reason ? `（${cue.review_reason}）` : ''}，这不是对错证明`
                : ''}
              <input
                value={cue.text}
                onChange={(event) => {
                  const next = cues.slice()
                  next[index] = { ...cue, text: event.target.value }
                  setCues(next)
                }}
              />
            </label>
          ))}
          <button type="button" className="studio-pill" disabled={busy} onClick={() => void reburn()}>
            {busy ? '正在保存…' : willBurn ? '按校对字幕重新烧录' : '保存校对，不烧进画面'}
          </button>
          {active.srt_url && (
            <button type="button" className="studio-quiet" onClick={() => downloadFile(active.srt_url || '')}>
              {active.captions_burned && !cues.some((cue) => !cueIsReviewed(cue))
                ? '下载已核对字幕稿'
                : '下载未核对草稿'}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

function ReviewRow({ item }: { item: ChenzeReviewCandidate }) {
  const notes = item.rights_notes || []
  return (
    <li>
      <b>{reviewLabel(item.status)}</b>
      <span className="tnum">{clock(item.start)}–{clock(item.end)}</span>
      {item.preview && <em>可预览</em>}
      {item.fit_label && <em>{item.fit_label}</em>}
      <p>{item.reason}</p>
      {item.text && <p className="studio-fine">{item.text}</p>}
      {notes.map((note) => <p key={note} className="studio-fine">{note}</p>)}
    </li>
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

  const load = useCallback(async () => {
    if (!jobId) return
    try {
      const [next, library] = await Promise.all([fetchJob(jobId), fetchVideos().catch(() => [] as Video[])])
      setJob(next)
      setVideos(library)
      setError('')
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }, [jobId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (!job || !['pending', 'running'].includes(job.status)) return
    const timer = window.setInterval(() => { void load() }, 2000)
    return () => window.clearInterval(timer)
  }, [job, load])

  const shorts = job?.result?.shorts || []
  const running = job?.status === 'pending' || job?.status === 'running'
  const active = shorts.find((short) => short.index === picked) || shorts[0] || null
  const step = studioStepIndex(job?.stage, job?.status)
  const layout = active?.layout || job?.result?.layout || job?.input?.layout
  const nativePreview = isOriginalFrame(active) || layout === 'original'
  const activeRatio = nativePreview ? previewAspect(active?.width, active?.height) : undefined
  const frameWidth = Number(active?.width)
  const frameHeight = Number(active?.height)
  const frameRatio = Number.isFinite(frameWidth) && Number.isFinite(frameHeight) && frameWidth >= 2 && frameHeight >= 2
    ? frameWidth / frameHeight
    : 16 / 9
  const sideRef = useRef<HTMLElement>(null)
  const sourceTitle = job
    ? taskSourceTitle({ title: job.label, input: job.input, result: job.result }, videos)
    : '成片'

  async function cancel() {
    if (!job) return
    try {
      setJob(await cancelJob(job.id))
      toast.success('已请求取消')
    } catch (cause) {
      toast.error(errorMessage(cause))
    }
  }

  async function retry() {
    if (!job || running) return
    try {
      const next = await retryDouyinProduce(job.id)
      toast.success('已按同样的原片和提示重新生成')
      navigate(`/edit/douyin/${encodeURIComponent(next.id)}`)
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

  async function copyText(short: DouyinShort) {
    try {
      await navigator.clipboard.writeText(copyBlock(short))
      toast.success('文案已复制')
    } catch {
      toast.error('复制失败，请手动选择文案')
    }
  }

  const statusLine = !job
    ? '正在读取'
    : job.status === 'success'
      ? `已生成 ${shorts.length} 条`
      : job.status === 'partial'
        ? `生成了 ${shorts.length} 条，有的没做成`
        : job.status === 'failed'
          ? '没有生成成片'
          : job.status === 'cancelled'
            ? '已取消'
            : (job.label || '处理中')

  useEffect(() => {
    sideRef.current?.scrollTo({ top: 0 })
  }, [active?.index])

  return (
    <div className="studio studio-job studio-stage">
      <header className="stage-bar">
        <nav className="stage-nav" aria-label="离开成片页">
          <Link to="/edit" className="studio-back"><ArrowLeft size={16} /> 返回智能剪辑</Link>
          <Link to="/tasks" className="studio-back"><ClockCounterClockwise size={16} /> 任务列表</Link>
        </nav>
        <div className="stage-heading">
          <h1>{sourceTitle}</h1>
          <p>{layoutName(layout)} · {statusLine}</p>
        </div>
        {job && running && (
          <p className="stage-percent" aria-label={`进度 ${Math.round(job.progress || 0)}%`}>
            <span className="tnum">{Math.round(job.progress || 0)}</span>
            <small>%</small>
          </p>
        )}
      </header>

      {error && <p className="studio-error">{error}</p>}

      {job && (
        <ol className="studio-steps stage-steps" aria-label="出片进度">
          {STUDIO_STEPS.map((item, index) => {
            const state = index < step ? 'is-done' : index === step ? 'is-now' : ''
            const fill = studioStepFill(index, step, job.progress || 0, job.status)
            return (
              <li
                key={item.id}
                className={`studio-step ${state}`}
                style={{ ['--step' as string]: `${fill}%` }}
                aria-current={index === step ? 'step' : undefined}
              >
                <i />
                <b>{item.label}</b>
              </li>
            )
          })}
        </ol>
      )}

      <div className="stage-board">
        <aside className="stage-list">
          <div className="stage-list-head">
            <span>成片</span>
            <b className="tnum">{shorts.length}</b>
          </div>
          {running && shorts.length > 0 && (
            <p className="studio-fine">已经做好的可以先看。其余还在渲染。</p>
          )}
          {shorts.length === 0 ? (
            <p className="studio-empty">
              {running ? '成片会在这里逐条出现。' : job ? '这次没有可切换的成片。' : '正在读取'}
            </p>
          ) : (
            <div role="listbox" aria-label="成片">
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
                      className={`stage-thumb ${isOriginalFrame(short) ? 'is-native' : 'is-tall'}`}
                      style={isOriginalFrame(short) ? { aspectRatio: previewAspect(short.width, short.height) } : undefined}
                    >
                      {short.cover_url ? <img src={short.cover_url} alt="" /> : <b className="tnum">{short.index}</b>}
                    </span>
                    <span className="stage-clip-text">
                      <strong>{short.title || `成片 ${short.index}`}</strong>
                      <em>
                        <span className="tnum">{clock(short.duration || short.end - short.start)}</span>
                        {typeof short.score === 'number' && short.score > 0 ? ` · ${short.score}` : ''}
                      </em>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </aside>

        <section className="stage-player" aria-label="成片预览">
          {active ? (
            <div
              className={nativePreview ? 'studio-player' : 'studio-phone'}
              style={nativePreview ? { ['--frame-ratio' as string]: frameRatio } : undefined}
            >
              <div className="studio-screen-glass" style={activeRatio ? { aspectRatio: activeRatio } : undefined}>
                {active.file_url ? (
                  <video
                    key={`${active.index}-${active.file_url}`}
                    src={active.file_url}
                    poster={active.cover_url || undefined}
                    controls
                    playsInline
                    preload="metadata"
                  />
                ) : (
                  active.cover_url && <img src={active.cover_url} alt={active.title} />
                )}
              </div>
            </div>
          ) : (
            <div className="stage-hold">
              {!job && <p>正在读取成片</p>}
              {job && running && (
                <>
                  <p className="stage-hold-percent" aria-hidden="true">
                    <span className="tnum">{Math.round(job.progress || 0)}</span>
                    <small>%</small>
                  </p>
                  <p aria-live="polite">{job.label || '正在处理'}</p>
                </>
              )}
              {job && !running && shorts.length === 0 && (job.status === 'success' || job.status === 'partial') && (
                <p>这次没有可预览的成片。换一条口播更集中的原片，或把想留的内容写具体一点。</p>
              )}
              {job && !running && shorts.length === 0 && job.status !== 'success' && job.status !== 'partial' && (
                <p>{job.status === 'cancelled' ? '这次生成已取消。' : '没有可预览的成片。'}</p>
              )}
            </div>
          )}
        </section>

        <aside className="stage-side" ref={sideRef} aria-label="成片信息">
          {job && running && (
            <button type="button" className="studio-quiet studio-cancel" onClick={() => void cancel()}>取消这次生成</button>
          )}
          {job && !running && (job.status === 'failed' || job.status === 'cancelled') && (
            <button type="button" className="studio-cta stage-retry" onClick={() => void retry()}>用同样的原片再试一次</button>
          )}
          {job && !running && (job.status === 'failed' || job.status === 'cancelled') && (job.logs || []).length > 0 && (
            <ul className="studio-fine stage-logs">
              {(job.logs || []).slice(-4).map((line) => <li key={line}>{line}</li>)}
            </ul>
          )}
          {job?.error?.message && (
            <p className={shorts.length ? 'studio-fine' : 'studio-error'}>
              {job.error.message}{job.error.action ? ` ${job.error.action}` : ''}
            </p>
          )}
          {(job?.result?.warnings || []).slice(0, 2).map((warning) => (
            <p key={warning} className="studio-fine">{warning}</p>
          ))}

          {active && job ? (
            <div className="studio-copy">
              <h2>{active.title}</h2>
              {shortHasUnverifiedSpeech(active) && (
                <p className="studio-fine">标题、简介和口播来自未核对转写，不能当成原话。</p>
              )}
              {(active.hashtags || []).length > 0 && <p className="studio-tags">{active.hashtags.join(' ')}</p>}
              {active.description && <p className="studio-desc">{active.description}</p>}
              {active.cover_url && (
                <figure className="stage-cover">
                  <img
                    src={active.cover_url}
                    alt="封面"
                    style={nativePreview && activeRatio ? { aspectRatio: activeRatio } : { aspectRatio: '9 / 16' }}
                  />
                  <figcaption>
                    <span>封面</span>
                    <button type="button" className="studio-quiet" onClick={() => downloadFile(active.cover_url || '')}>下载封面</button>
                  </figcaption>
                </figure>
              )}
              <p className="studio-fine">{selectionNote(job, active)}</p>
              {(active.asr_cues || []).length > 0 && (
                <ol className="studio-fine" aria-label="未核对的口播时间">
                  {(active.asr_cues || []).map((cue, index) => (
                    <li key={`${cue.start}-${index}`}>{clock(cue.start)}–{clock(cue.end)} {cue.text}</li>
                  ))}
                </ol>
              )}
              <p className="studio-fine">
                {clock(active.duration || active.end - active.start)}
                {typeof active.score === 'number' && active.score > 0 ? ` · 评分 ${active.score}` : ''}
                {' · '}{framingLabel(active)}
                {active.captions_burned
                  ? (shortHasUnverifiedSpeech(active) ? ' · 已烧进画面，文字仍未核对' : ' · 已烧录核对后的文字')
                  : ' · 没有另烧口播字幕'}
                {active.review_status === 'pending' ? ' · 待复核，不是定稿' : ''}
                {active.publication_approved === false && active.review_status ? ' · 未批准发布' : ''}
              </p>
              <div className="studio-actions">
                <button
                  type="button"
                  className="studio-cta"
                  disabled={!active.file_url}
                  onClick={() => downloadFile(`${active.file_url}?download=1`)}
                >
                  下载视频
                </button>
                <div className="studio-action-row">
                  {active.kit_url && (
                    <button type="button" className="studio-pill" onClick={() => downloadFile(active.kit_url || '')}>
                      下载这条发布包
                    </button>
                  )}
                  <button type="button" className="studio-pill" onClick={() => void copyText(active)}>复制文案</button>
                </div>
                <div className="studio-action-row">
                  <button
                    type="button"
                    className="studio-quiet"
                    disabled={Boolean(active.video_id) || saving === active.index || running}
                    onClick={() => void save([active.index])}
                  >
                    {active.video_id ? '已入库' : saving === active.index ? '入库中…' : '入库'}
                  </button>
                  <button
                    type="button"
                    className="studio-quiet"
                    disabled={saving === 'export' || running}
                    onClick={() => void save([active.index], true)}
                  >
                    {saving === 'export' ? '正在入库…' : '封面与导出'}
                  </button>
                  {job.result?.pack_url && (
                    <button type="button" className="studio-quiet" onClick={() => downloadFile(job.result?.pack_url || '')}>
                      下载全部
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="studio-empty">成片准备好后，标题、字幕、封面和下载会出现在这里。</p>
          )}

          {job && (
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
          {job && <ChenzePanel job={job} />}
        </aside>
      </div>
    </div>
  )
}
