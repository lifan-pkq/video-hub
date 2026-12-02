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
import { Switch, toast } from '../ui'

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
      const [taskList, videoList, health] = await Promise.all([
        fetchTasks(),
        fetchVideos(),
        fetchHealth().catch(() => null),
      ])
      setTasks(taskList.filter((task) => task.kind === 'edit.douyin'))
      setVideos(videoList)
      setCapabilityNotes((health?.capabilities || []).filter((item) => item.id === 'llm' || item.id === 'asr'))
      setLoadError('')
    } catch (error) {
      setLoadError(errorMessage(error))
    }
  }, [])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => { void load() }, 4000)
    return () => window.clearInterval(timer)
  }, [load])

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
        toast.error('单条最长请填 5 到 90 的整数秒。这是上限，默认 30。')
        return
      }
      const limitSeconds = Number(rawLimit)
      if (limitSeconds < 5 || limitSeconds > 90) {
        toast.error('单条最长请填 5 到 90 的整数秒。这是上限，默认 30。')
        return
      }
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
    <div className="studio">
      <header className="studio-hero">
        <p className="studio-kicker">一键出片</p>
        <h1 className="studio-title">一条长片，<br />一组抖音短视频。</h1>
        <p className="studio-lead">
          从素材库选访谈、直播回放或口播。转写、选段、渲染，交出竖屏成片、封面和文案。发布你自己来。
        </p>
      </header>

      {loadError && <p className="studio-error">{loadError}</p>}

      <section className="studio-board" aria-label="选择原片并生成">
        <div className="studio-source">
          <div className="studio-reel-head">
            <div>
              <h2>原片</h2>
              <p>素材库 · {videos.length}</p>
            </div>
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
          </div>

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
            <div className="studio-reel" role="listbox" aria-label="素材库原片">
              {visible.map((video) => {
                const on = video.id === selectedVideoId
                return (
                  <button
                    key={video.id}
                    type="button"
                    role="option"
                    aria-selected={on}
                    className={`studio-frame ${on ? 'is-on' : ''}`}
                    onClick={() => setSelectedVideoId(video.id)}
                  >
                    <span className="studio-still">
                      {video.cover_url ? <img src={video.cover_url} alt="" /> : <b>{video.title.slice(0, 1)}</b>}
                      <i className="tnum">{clock(video.duration)}</i>
                    </span>
                    <strong>{video.title}</strong>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <form
          className="studio-compose"
          onSubmit={(event) => {
            event.preventDefault()
            void startProduce()
          }}
        >
          <div className="studio-feature" aria-hidden="true">
            {selected?.cover_url
              ? <img src={selected.cover_url} alt="" />
              : selected
                ? <b>{selected.title.slice(0, 1)}</b>
                : null}
          </div>
          <div className="studio-picked">
            <h2>{selected ? selected.title : '先选一条原片'}</h2>
            {selected && <span className="tnum">{clock(selected.duration)}</span>}
          </div>
          <input
            className="studio-prompt"
            value={instruction}
            maxLength={400}
            onChange={(event) => setInstruction(event.target.value)}
            placeholder="想留什么，可选。例如只生成1条，时长不超过15秒"
            aria-label="想留什么样的片段"
          />
          <label className="studio-limit">
            <span>单条最长（秒）</span>
            <input
              value={maxSeconds}
              inputMode="numeric"
              maxLength={2}
              onChange={(event) => setMaxSeconds(event.target.value.replace(/[^\d]/g, '').slice(0, 2))}
              placeholder="30"
              aria-label="单条最长秒数"
            />
          </label>
          <p className="studio-fine">这是上限，不是精确时长。成片会收到完整句尾，通常更短。放不进就失败，不会静默保留整段。旧接口不传这个字段时，仍用原来的系统窗口。</p>
          {capabilityNotes.map((item) => (
            <p key={item.id} className="studio-fine">{item.summary} {item.next}</p>
          ))}
          <div className="studio-layouts" role="radiogroup" aria-label="成片版式">
            {LAYOUTS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={layout === item.id}
                className={`studio-layout ${layout === item.id ? 'is-on' : ''}`}
                onClick={() => setLayout(item.id)}
              >
                <strong>{item.title}</strong>
                <span>{item.detail}</span>
              </button>
            ))}
          </div>
          {layout === 'original' && (
            <p className="studio-fine">
              成片跟随原片宽高比，横屏不会被裁成 9:16。最长边不超过现有竖屏成片的尺寸上限，较小的画面也不会被放大。字幕、封面、标题、话题和简介仍会生成。
            </p>
          )}
          <div className="studio-chenze">
            <div className="studio-chenze-row">
              <Switch checked={chenzeStyle} onChange={setChenzeStyle} label="使用陈泽剪辑方式" />
              <div>
                <strong>陈泽剪辑方式</strong>
                <p className="studio-fine">可选，默认关闭。关闭时仍按现在的方式选段和出片。</p>
              </div>
            </div>
            {chenzeStyle && (
              <>
                <p className="studio-fine">
                  打开后会自动识别事件单元并挑选候选，不用逐条手点规则。知识包 v1 的个人风格还没有人工验收，没被明确打开的规则不会自动执行。账号要对上已核的「陈泽-」、抖音号 9896719.（含尾点）和本人主页，同名或转载不会当成本人。
                </p>
                <div className="studio-chenze-fields">
                  <label>
                    展示名
                    <input value={chenzeName} onChange={(event) => setChenzeName(event.target.value)} placeholder="陈泽-" autoComplete="off" />
                  </label>
                  <label>
                    抖音号
                    <input value={chenzeId} onChange={(event) => setChenzeId(event.target.value)} placeholder="9896719." autoComplete="off" />
                  </label>
                  <label className="studio-chenze-wide">
                    本人主页
                    <input value={chenzeHome} onChange={(event) => setChenzeHome(event.target.value)} placeholder="已核本人主页链接" autoComplete="off" />
                  </label>
                  <label>
                    栏目
                    <select
                      value={chenzeColumn}
                      onChange={(event) => setChenzeColumn(event.target.value as '' | '综艺' | '评审' | '游戏' | '通用保真')}
                    >
                      {CHENZE_COLUMNS.map((item) => (
                        <option key={item.title} value={item.id}>{item.title}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    单条时长上限（秒）
                    <input
                      value={chenzeLimit}
                      onChange={(event) => setChenzeLimit(event.target.value)}
                      inputMode="decimal"
                      placeholder="不填则用本次成片上限"
                    />
                  </label>
                </div>
              </>
            )}
          </div>
          <div className="studio-layouts" role="radiogroup" aria-label="原片字幕">
            {CAPTION_SOURCES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={sourceCaptions === item.id}
                className={`studio-layout ${sourceCaptions === item.id ? 'is-on' : ''}`}
                onClick={() => setSourceCaptions(item.id)}
              >
                <strong>{item.title}</strong>
                <span>{item.detail}</span>
              </button>
            ))}
          </div>
          <p className="studio-fine">
            原片字幕和文字效果是分开的。选「原片已有字幕」或「还不确定」时，即使文字效果关闭，也不会把转写再烧一遍。不会擦掉原画面里的字，也没有自动识别画面字幕。
          </p>
          <div className="studio-chenze">
            <div className="studio-chenze-row">
              <Switch checked={textEnhance} onChange={setTextEnhance} label="使用文字与轻效果" />
              <div>
                <strong>文字与轻效果</strong>
                <p className="studio-fine">可选，默认关闭。关闭后不加成片样式。口播字幕烧不烧，由上面的原片字幕选择决定。这些是通用效果，不是已验收的陈泽风格。</p>
              </div>
            </div>
            {textEnhance && (
              <>
                <p className="studio-fine">
                  {sourceCaptions === 'transcribe'
                    ? '口播字幕会按所选样式烧进画面，烧进去之后仍要核对。'
                    : '当前选择不会另烧口播字幕。这里的样式只作用于旁注。'}
                  旁注是你加的说明，不是原话。原声会保留，这里不加音乐或音效。
                </p>
                <div className="studio-chenze-fields">
                  <label>
                    字幕样式
                    <select value={textStyle} onChange={(event) => setTextStyle(event.target.value as TextEnhanceOptions['style'])}>
                      <option value="outline">白字描边</option>
                      <option value="yellow">黄字描边</option>
                      <option value="plain">纯白</option>
                    </select>
                  </label>
                  <label>
                    字的动效
                    <select value={textMotion} onChange={(event) => setTextMotion(event.target.value as TextEnhanceOptions['emphasis'])}>
                      <option value="none">不动</option>
                      <option value="fade">淡入淡出</option>
                      <option value="pop">轻微弹出</option>
                    </select>
                  </label>
                  <label>
                    画面
                    <select value={textFade ? 'yes' : 'no'} onChange={(event) => setTextFade(event.target.value === 'yes')}>
                      <option value="no">不淡化</option>
                      <option value="yes">开头结尾淡入淡出</option>
                    </select>
                  </label>
                  <label className="studio-chenze-wide">
                    旁注（编辑说明，不是原话）
                    <input value={titleNote} maxLength={40} onChange={(event) => setTitleNote(event.target.value)} placeholder="例如：只保留观点，不代表原片结论" />
                  </label>
                </div>
              </>
            )}
          </div>
          <button className="studio-cta" type="submit" disabled={starting || !selectedVideoId} aria-busy={starting}>
            {starting ? '正在提交…' : '生成抖音短视频'}
          </button>
          <p className="studio-fine">
            最多大约 10 条，先出更值得发的。转写在本机按需进行。不会登录抖音，也不会自动发布。
          </p>
        </form>
      </section>

      <section className="studio-history" aria-label="出片记录">
        <div className="studio-reel-head">
          <div>
            <h2>出片记录</h2>
            <p>{tasks.length ? `${tasks.length} 次` : '还没有成片'}</p>
          </div>
        </div>
        {tasks.length === 0 ? (
          <p className="studio-empty">选好原片，点一次生成。完成后可以在这里回来看。</p>
        ) : (
          <div className="studio-reel studio-reel-tall">
            {tasks.map((task) => {
              const coverShort = task.result?.shorts?.find((short) => short.cover_url)
              const cover = coverShort?.cover_url
              const running = task.status === 'pending' || task.status === 'running'
              const title = taskSourceTitle(task, videos)
              const nativeHistory = task.input?.layout === 'original' || task.result?.layout === 'original'
              const historyRatio = nativeHistory
                ? previewAspect(coverShort?.width, coverShort?.height)
                : undefined
              return (
                <article key={task.id} className="studio-memory">
                  <button type="button" className="studio-frame" onClick={() => navigate(editTaskPath(task))}>
                    <span
                      className={`studio-still ${nativeHistory ? 'studio-still-native' : 'studio-still-tall'} ${running ? 'is-live' : ''}`}
                      style={historyRatio ? { aspectRatio: historyRatio } : undefined}
                    >
                      {cover ? <img src={cover} alt="" /> : <b className="tnum">{Math.round(task.progress || 0)}</b>}
                      <i>{historyLabel(task)}</i>
                    </span>
                    <strong>{title}</strong>
                    <em>{formatRelative(task.created_at)}</em>
                  </button>
                  {running && (
                    <button type="button" className="studio-quiet" onClick={() => void cancel(task.id)}>取消</button>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
