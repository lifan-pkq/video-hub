import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  cancelJob,
  editTaskPath,
  errorMessage,
  fetchHealth,
  fetchTasks,
  fetchVideos,
  formatRelative,
  startDouyinProduce,
  type ChenzeOptions,
  type DouyinLayout,
  type SourceCaptions,
  type TextEnhanceOptions,
  type CapabilityStatus,
  type TaskSummary,
  type Video,
} from '../api'
import { clock, historyLabel, previewAspect, taskSourceTitle } from '../features/edit/studio'
import { Button, Switch, toast } from '../ui'
import { SourcePlayer, WorkbenchLayout } from '../components/WorkbenchLayout'
import { usePolling } from '../hooks/usePolling'

const LAYOUTS: Array<{ id: DouyinLayout; title: string; detail: string }> = [
  { id: 'interview', title: '访谈式', detail: '跟着说话人裁成 9:16' },
  { id: 'podcast', title: '满屏播客式', detail: '完整画面，背景铺满' },
  { id: 'original', title: '保持原视频比例', detail: '横屏按横屏，竖屏按竖屏' },
]

const CAPTION_SOURCES: Array<{ id: SourceCaptions; title: string; detail: string }> = [
  { id: 'unknown', title: '还不确定', detail: '只出转写草稿，不烧进画面' },
  { id: 'burned_in', title: '原片已有字幕', detail: '不再烧一层转写' },
  { id: 'none', title: '不要另加字幕', detail: '保留画面，转写只供核对' },
  { id: 'transcribe', title: '烧录转写字幕', detail: '把草稿烧进画面' },
]

const DEFAULT_CLIP_CAP_SECONDS = '30'

const CHENZE_COLUMNS: Array<{ id: '' | '综艺' | '评审' | '游戏' | '通用保真'; title: string }> = [
  { id: '', title: '自动识别栏目' },
  { id: '综艺', title: '综艺' },
  { id: '评审', title: '评审' },
  { id: '游戏', title: '游戏' },
  { id: '通用保真', title: '通用保真' },
]

export default function EditPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [tasks, setTasks] = useState<TaskSummary[]>([])
  const [videos, setVideos] = useState<Video[]>([])
  const [loadError, setLoadError] = useState('')
  const [selectedVideoId, setSelectedVideoId] = useState(0)
  const [query, setQuery] = useState('')
  const [instruction, setInstruction] = useState('')
  const [maxSeconds, setMaxSeconds] = useState(DEFAULT_CLIP_CAP_SECONDS)
  const [maxSecondsError, setMaxSecondsError] = useState('')
  const [capabilityNotes, setCapabilityNotes] = useState<CapabilityStatus[]>([])
  const [layout, setLayout] = useState<DouyinLayout>('interview')
  const [chenzeStyle, setChenzeStyle] = useState(false)
  const [chenzeName, setChenzeName] = useState('')
  const [chenzeId, setChenzeId] = useState('')
  const [chenzeHome, setChenzeHome] = useState('')
  const [chenzeColumn, setChenzeColumn] = useState<'' | '综艺' | '评审' | '游戏' | '通用保真'>('')
  const [chenzeLimit, setChenzeLimit] = useState('')
  const [textEnhance, setTextEnhance] = useState(false)
  const [sourceCaptions, setSourceCaptions] = useState<SourceCaptions>('unknown')
  const [titleNote, setTitleNote] = useState('')
  const [textStyle, setTextStyle] = useState<TextEnhanceOptions['style']>('outline')
  const [textMotion, setTextMotion] = useState<TextEnhanceOptions['emphasis']>('none')
  const [textFade, setTextFade] = useState(false)
  const [starting, setStarting] = useState(false)
  const appliedChenzeFor = useRef(0)

  const load = useCallback(async () => {
    try {
      const [taskList, videoList] = await Promise.all([
        fetchTasks(),
        fetchVideos(),
      ])
      setTasks(taskList.filter((task) => task.kind === 'edit.douyin'))
      setVideos(videoList)
      setLoadError('')
    } catch (error) {
      setLoadError(errorMessage(error))
    }
  }, [])

  useEffect(() => {
    void load()
    void fetchHealth()
      .then((health) => {
        setCapabilityNotes((health?.capabilities || []).filter((item) => item.id === 'llm' || item.id === 'asr'))
      })
      .catch(() => {})
  }, [load])

  const hasActiveTasks = tasks.some((task) => task.status === 'pending' || task.status === 'running')
  usePolling(load, hasActiveTasks ? 4000 : 15000)

  useEffect(() => {
    const ids = (location.state as { videoIds?: number[] } | null)?.videoIds
    const first = ids?.find((id) => id > 0)
    if (first) setSelectedVideoId(first)
  }, [location.state])

  const selected = videos.find((video) => video.id === selectedVideoId) || null

  useEffect(() => {
    if (!selected || appliedChenzeFor.current === selected.id) return
    appliedChenzeFor.current = selected.id
    const options = selected.chenze
    setChenzeStyle(Boolean(selected.chenze_style))
    setChenzeName(options?.display_name || '')
    setChenzeId(options?.douyin_id || '')
    setChenzeHome(options?.homepage_url || '')
    const column = options?.column
    setChenzeColumn(column === '综艺' || column === '评审' || column === '游戏' || column === '通用保真' ? column : '')
    setChenzeLimit(options?.max_seconds ? String(options.max_seconds) : '')
  }, [selected])
  const needle = query.trim().toLowerCase()
  const visible = useMemo(
    () => videos.filter((video) => !needle || video.title.toLowerCase().includes(needle)),
    [needle, videos],
  )

  async function startProduce() {
    if (!selectedVideoId || starting) {
      if (!selectedVideoId) toast.error('先选一条素材库里的原片')
      return
    }
    setStarting(true)
    try {
      const limit = Number(chenzeLimit)
      const chenze: ChenzeOptions | undefined = chenzeStyle
        ? {
            display_name: chenzeName.trim(),
            douyin_id: chenzeId.trim(),
            homepage_url: chenzeHome.trim(),
            column: chenzeColumn,
            ...(chenzeLimit.trim() && Number.isFinite(limit) && limit > 0 ? { max_seconds: limit } : {}),
          }
        : undefined
      const enhance: TextEnhanceOptions | undefined = textEnhance
        ? {
            enabled: true,
            captions: sourceCaptions === 'transcribe',
            title_text: titleNote.trim(),
            style: textStyle,
            emphasis: textMotion,
            fade: textFade,
          }
        : { enabled: false }
      const rawLimit = maxSeconds.trim()
      if (!/^\d+$/.test(rawLimit)) {
        setMaxSecondsError('请输入 5 到 90 的整数秒。')
        return
      }
      const limitSeconds = Number(rawLimit)
      if (limitSeconds < 5 || limitSeconds > 90) {
        setMaxSecondsError('请输入 5 到 90 的整数秒。')
        return
      }
      setMaxSecondsError('')
      const job = await startDouyinProduce(
        selectedVideoId,
        instruction.trim(),
        0,
        layout,
        chenzeStyle,
        chenze,
        enhance,
        sourceCaptions,
        limitSeconds,
      )
      toast.success('已开始生成抖音短视频')
      navigate(editTaskPath(job))
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setStarting(false)
    }
  }

  async function cancel(taskId: string) {
    try {
      await cancelJob(taskId)
      toast.success('已请求取消')
      void load()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <WorkbenchLayout
      title="智能剪辑"
      subtitle="从素材库选访谈、直播回放或口播。转写、选段、渲染，交出竖屏成片、封面和文案。发布你自己来。"
      listLabel="原片"
      listCount={videos.length}
      banner={loadError ? <p className="studio-error">{loadError}</p> : null}
      list={(
        <div className="stage-stack">
          {videos.length > 0 && (
            <input
              className="studio-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索标题"
              aria-label="搜索原片"
              type="search"
            />
          )}
          {videos.length === 0 ? (
            <div className="studio-empty">
              <p>库里还没有原片。</p>
              <div className="studio-links">
                <Link to="/videos">去素材库</Link>
                <Link to="/download">去下载</Link>
                <Link to="/record">去录制</Link>
              </div>
            </div>
          ) : visible.length === 0 ? (
            <p className="studio-empty">没有标题匹配的原片。</p>
          ) : (
            <div role="listbox" aria-label="素材库原片">
              {visible.map((video) => {
                const on = video.id === selectedVideoId
                return (
                  <button
                    key={video.id}
                    type="button"
                    role="option"
                    aria-selected={on}
                    className={`stage-clip ${on ? 'is-on' : ''}`}
                    onClick={() => setSelectedVideoId(video.id)}
                  >
                    <span className="stage-thumb is-native">
                      {video.cover_url ? <img src={video.cover_url} alt="" /> : <b>{video.title.slice(0, 1)}</b>}
                    </span>
                    <span className="stage-clip-text">
                      <strong>{video.title}</strong>
                      <em className="tnum">{clock(video.duration)}</em>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
      canvas={(
        <div className="stage-stack">
          {selected?.file_url ? (
            <SourcePlayer src={selected.file_url} poster={selected.cover_url} width={selected.width} height={selected.height} />
          ) : (
            <p className="studio-empty">先从左侧选一条原片，画面会显示在这里。</p>
          )}
        <form
          className="studio-compose edit-compose"
          onSubmit={(event) => {
            event.preventDefault()
            void startProduce()
          }}
        >
          <div className="studio-picked">
            <h2>{selected ? selected.title : '先选一条原片'}</h2>
            {selected && <span className="timecode-inline">{clock(selected.duration)}</span>}
          </div>

          <section className="form-section" aria-labelledby="clip-request">
            <div className="form-section-head"><span>01</span><div><h3 id="clip-request">片段要求</h3><p>告诉系统想保留什么；留空则自动选段。</p></div></div>
            <label className="field-label">
              想留下的内容（可选）
              <input
                className="studio-prompt"
                value={instruction}
                maxLength={400}
                onChange={(event) => setInstruction(event.target.value)}
                placeholder="例如：只保留关于选择的讨论，生成 1 条"
              />
            </label>
            <label className="studio-limit">
              <span>单条最长（秒）</span>
              <input
                value={maxSeconds}
                inputMode="numeric"
                maxLength={2}
                aria-invalid={Boolean(maxSecondsError)}
                onChange={(event) => { setMaxSeconds(event.target.value.replace(/[^\d]/g, '').slice(0, 2)); setMaxSecondsError('') }}
                placeholder="30"
                aria-label="单条最长秒数"
              />
            </label>
            {maxSecondsError ? <p className="field-error" role="alert">{maxSecondsError}</p> : <p className="studio-fine">这是时长上限，成片会尽量保留完整句尾。</p>}
            {capabilityNotes.map((item) => <p key={item.id} className="studio-fine">{item.summary} {item.next}</p>)}
          </section>

          <section className="form-section" aria-labelledby="frame-request">
            <div className="form-section-head"><span>02</span><div><h3 id="frame-request">画面与字幕</h3><p>选择成片画幅，以及是否烧录转写字幕。</p></div></div>
            <fieldset className="field-set">
              <legend>成片版式</legend>
              <div className="choice-grid" role="radiogroup" aria-label="成片版式">
                {LAYOUTS.map((item) => (
                  <button key={item.id} type="button" role="radio" aria-checked={layout === item.id} className={`choice-card ${layout === item.id ? 'is-on' : ''}`} onClick={() => setLayout(item.id)}>
                    <strong>{item.title}</strong><span>{item.detail}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            {layout === 'original' && <p className="studio-fine">横屏保持横屏，竖屏保持竖屏；不会强制裁成 9:16。</p>}
            <fieldset className="field-set">
              <legend>原片字幕</legend>
              <div className="choice-grid is-captions" role="radiogroup" aria-label="原片字幕">
                {CAPTION_SOURCES.map((item) => (
                  <button key={item.id} type="button" role="radio" aria-checked={sourceCaptions === item.id} className={`choice-card ${sourceCaptions === item.id ? 'is-on' : ''}`} onClick={() => setSourceCaptions(item.id)}>
                    <strong>{item.title}</strong><span>{item.detail}</span>
                  </button>
                ))}
              </div>
            </fieldset>
            <p className="studio-fine">不会擦除原画面已有字幕。「还不确定」只生成转写草稿，不额外烧录。</p>
          </section>

          <section className="form-section" aria-labelledby="advanced-request">
            <div className="form-section-head"><span>03</span><div><h3 id="advanced-request">高级选项</h3><p>默认关闭，不影响基础智能剪辑。</p></div></div>
            <details className="form-disclosure">
              <summary><span>陈泽剪辑方式</span><small>{chenzeStyle ? '已启用' : '可选'}</small></summary>
              <div className="form-disclosure-body">
                <div className="studio-chenze-row"><Switch checked={chenzeStyle} onChange={setChenzeStyle} label="使用陈泽剪辑方式" /><div><strong>启用陈泽剪辑方式</strong><p className="studio-fine">自动识别事件单元并挑选候选。账号信息需与已核本人账号一致。</p></div></div>
                {chenzeStyle && (
                  <>
                    <p className="studio-fine">个人风格知识包尚未人工验收；同名或转载账号不会当成本人。</p>
                    <div className="studio-chenze-fields">
                      <label>展示名<input value={chenzeName} onChange={(event) => setChenzeName(event.target.value)} placeholder="陈泽-" autoComplete="off" /></label>
                      <label>抖音号<input value={chenzeId} onChange={(event) => setChenzeId(event.target.value)} placeholder="9896719." autoComplete="off" /></label>
                      <label className="studio-chenze-wide">本人主页<input value={chenzeHome} onChange={(event) => setChenzeHome(event.target.value)} placeholder="已核本人主页链接" autoComplete="off" /></label>
                      <label>栏目<select value={chenzeColumn} onChange={(event) => setChenzeColumn(event.target.value as '' | '综艺' | '评审' | '游戏' | '通用保真')}>{CHENZE_COLUMNS.map((item) => <option key={item.title} value={item.id}>{item.title}</option>)}</select></label>
                      <label>单条时长上限（秒）<input value={chenzeLimit} onChange={(event) => setChenzeLimit(event.target.value)} inputMode="decimal" placeholder="不填则用本次成片上限" /></label>
                    </div>
                  </>
                )}
              </div>
            </details>

            <details className="form-disclosure">
              <summary><span>文字与轻效果</span><small>{textEnhance ? '已启用' : '可选'}</small></summary>
              <div className="form-disclosure-body">
                <div className="studio-chenze-row"><Switch checked={textEnhance} onChange={setTextEnhance} label="使用文字与轻效果" /><div><strong>启用文字与轻效果</strong><p className="studio-fine">通用字幕和旁注样式，不代表已验收的陈泽风格。</p></div></div>
                {textEnhance && (
                  <>
                    <p className="studio-fine">{sourceCaptions === 'transcribe' ? '转写口播字幕会按所选样式烧录，请核对成片。' : '当前不另烧口播字幕，这里的样式只作用于旁注。'} 原声会保留。</p>
                    <div className="studio-chenze-fields">
                      <label>字幕样式<select value={textStyle} onChange={(event) => setTextStyle(event.target.value as TextEnhanceOptions['style'])}><option value="outline">白字描边</option><option value="yellow">黄字描边</option><option value="plain">纯白</option></select></label>
                      <label>字的动效<select value={textMotion} onChange={(event) => setTextMotion(event.target.value as TextEnhanceOptions['emphasis'])}><option value="none">不动</option><option value="fade">淡入淡出</option><option value="pop">轻微弹出</option></select></label>
                      <label>画面<select value={textFade ? 'yes' : 'no'} onChange={(event) => setTextFade(event.target.value === 'yes')}><option value="no">不淡化</option><option value="yes">开头结尾淡入淡出</option></select></label>
                      <label className="studio-chenze-wide">旁注（编辑说明，不是原话）<input value={titleNote} maxLength={40} onChange={(event) => setTitleNote(event.target.value)} placeholder="例如：只保留观点，不代表原片结论" /></label>
                    </div>
                  </>
                )}
              </div>
            </details>
          </section>

          <div className="edit-submit">
            <div className="edit-submit-copy"><strong>{selected ? selected.title : '尚未选择原片'}</strong><span>{LAYOUTS.find((item) => item.id === layout)?.title} · 最长 {maxSeconds || '—'} 秒</span></div>
            <Button variant="primary" type="submit" loading={starting} disabled={!selectedVideoId} className="w-full sm:w-auto">生成抖音短视频</Button>
            <p>最多约 10 条。转写在本机进行，不会自动发布。</p>
          </div>
        </form>
        </div>
      )}
      side={(
        <div className="stage-stack">
          <div className="stage-list-head"><span>出片记录</span><b className="tnum">{tasks.length}</b></div>
          {tasks.length === 0 ? (
            <p className="studio-empty">选好原片，点一次生成。完成后可以在这里回来看。</p>
          ) : (
            <div role="listbox" aria-label="出片记录">
              {tasks.map((task) => {
                const coverShort = task.result?.shorts?.find((short) => short.cover_url)
                const cover = coverShort?.cover_url
                const running = task.status === 'pending' || task.status === 'running'
                const title = taskSourceTitle(task, videos)
                const nativeHistory = task.input?.layout === 'original' || task.result?.layout === 'original'
                const historyRatio = nativeHistory ? previewAspect(coverShort?.width, coverShort?.height) : undefined
                return (
                  <div key={task.id}>
                    <Link to={editTaskPath(task)} className="stage-clip">
                      <span
                        className={`stage-thumb ${nativeHistory ? 'is-native' : 'is-tall'}`}
                        style={historyRatio ? { aspectRatio: historyRatio } : undefined}
                      >
                        {cover ? <img src={cover} alt="" /> : <b className="tnum">{Math.round(task.progress || 0)}</b>}
                      </span>
                      <span className="stage-clip-text">
                        <strong>{title}</strong>
                        <em>{historyLabel(task)} · {formatRelative(task.created_at)}</em>
                      </span>
                    </Link>
                    {running && (
                      <button type="button" className="studio-quiet" onClick={() => void cancel(task.id)}>取消</button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
    />
  )
}
