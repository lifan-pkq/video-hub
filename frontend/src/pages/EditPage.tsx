import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  MagnifyingGlass,
  Sparkle,
  StopCircle,
  VideoCamera,
} from '@phosphor-icons/react'
import {
  cancelJob,
  editTaskPath,
  errorMessage,
  fetchHealth,
  fetchTasks,
  fetchVideos,
  formatRelative,
  startDouyinProduce,
  type CapabilityStatus,
  type ChenzeOptions,
  type DouyinLayout,
  type SourceCaptions,
  type TaskSummary,
  type TextEnhanceOptions,
  type Video,
} from '../api'
import { clock, historyLabel, previewAspect, taskSourceTitle } from '../features/edit/studio'
import { Button, ChoiceCard, Input, Select, Switch, Tabs, TextArea, toast, type ChoiceOption } from '../ui'
import { SourcePlayer, WorkbenchLayout } from '../components/WorkbenchLayout'
import { usePolling } from '../hooks/usePolling'

const LAYOUTS: ChoiceOption<DouyinLayout>[] = [
  { value: 'interview', title: '访谈竖屏 9:16', detail: '自动追踪说话人构图' },
  { value: 'podcast', title: '满屏播客式', detail: '完整画面居中背景虚化' },
  { value: 'original', title: '保持原比例', detail: '横屏仍横屏，不强制裁切' },
]

const CAPTION_SOURCES: ChoiceOption<SourceCaptions>[] = [
  { value: 'unknown', title: '还不确定', detail: '仅出转写草稿，不烧画面' },
  { value: 'burned_in', title: '原片已有字幕', detail: '不重复烧录新字幕' },
  { value: 'none', title: '不加字幕', detail: '保持干净原画面' },
  { value: 'transcribe', title: '烧录转写字幕', detail: '直接烧入成片画面' },
]

const DURATION_PRESETS = ['15', '30', '45', '60']

const CHENZE_COLUMNS = [
  { value: '', label: '自动识别栏目' },
  { value: '综艺', label: '综艺' },
  { value: '评审', label: '评审' },
  { value: '游戏', label: '游戏' },
  { value: '通用保真', label: '通用保真' },
]

export default function EditPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [videos, setVideos] = useState<Video[]>([])
  const [tasks, setTasks] = useState<TaskSummary[]>([])
  const [leftTab, setLeftTab] = useState<'videos' | 'history'>('videos')
  const [configTab, setConfigTab] = useState<'basic' | 'advanced'>('basic')

  const [selectedVideoId, setSelectedVideoId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [instruction, setInstruction] = useState('')
  const [maxSeconds, setMaxSeconds] = useState('30')
  const [maxSecondsError, setMaxSecondsError] = useState('')
  const [layout, setLayout] = useState<DouyinLayout>('interview')
  const [sourceCaptions, setSourceCaptions] = useState<SourceCaptions>('unknown')
  const [capabilityNotes, setCapabilityNotes] = useState<CapabilityStatus[]>([])

  const [chenzeStyle, setChenzeStyle] = useState(false)
  const [chenzeName, setChenzeName] = useState('')
  const [chenzeId, setChenzeId] = useState('')
  const [chenzeHome, setChenzeHome] = useState('')
  const [chenzeColumn, setChenzeColumn] = useState<'' | '综艺' | '评审' | '游戏' | '通用保真'>('')
  const [chenzeLimit, setChenzeLimit] = useState('')
  const [textEnhance, setTextEnhance] = useState(false)
  const [textStyle, setTextStyle] = useState<TextEnhanceOptions['style']>('outline')
  const [textMotion, setTextMotion] = useState<TextEnhanceOptions['emphasis']>('none')
  const [textFade, setTextFade] = useState(false)
  const [titleNote, setTitleNote] = useState('')
  const [starting, setStarting] = useState(false)
  const [loadError, setLoadError] = useState('')
  const appliedChenzeFor = useRef<number | null>(null)

  const load = useCallback(async () => {
    try {
      const [taskList, videoList] = await Promise.all([fetchTasks(), fetchVideos()])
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

  useEffect(() => {
    if (selectedVideoId == null && videos.length > 0) {
      setSelectedVideoId(videos[0].id)
    }
  }, [selectedVideoId, videos])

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

  const visible = useMemo(() => {
    const keyword = query.trim().toLowerCase()
    return keyword ? videos.filter((video) => video.title.toLowerCase().includes(keyword)) : videos
  }, [videos, query])

  async function startProduce() {
    if (!selectedVideoId || starting) return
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
    setStarting(true)
    try {
      const limit = Number(chenzeLimit)
      const chenze: ChenzeOptions | undefined = chenzeStyle
        ? {
            display_name: chenzeName.trim() || undefined,
            douyin_id: chenzeId.trim() || undefined,
            homepage_url: chenzeHome.trim() || undefined,
            column: chenzeColumn || undefined,
            max_seconds: Number.isFinite(limit) && limit >= 5 ? limit : undefined,
          }
        : undefined
      const enhance: TextEnhanceOptions = textEnhance
        ? {
            enabled: true,
            title_text: titleNote.trim(),
            style: textStyle,
            emphasis: textMotion,
            fade: textFade,
          }
        : { enabled: false }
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

  async function cancel(jobId: string) {
    try {
      await cancelJob(jobId)
      toast.success('已请求取消')
      void load()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  const advancedCount = (chenzeStyle ? 1 : 0) + (textEnhance ? 1 : 0)

  return (
    <WorkbenchLayout
      title="智能剪辑"
      subtitle="选定素材 → 配置版式与时长 → 本机转写选段并生成竖屏成片、封面与文案。"
      listLabel={leftTab === 'videos' ? '素材原片' : '出片记录'}
      listCount={leftTab === 'videos' ? videos.length : tasks.length}
      sideLabel="剪辑配置"
      player
      banner={loadError ? <p className="studio-error">{loadError}</p> : null}
      list={(
        <div className="flex h-full flex-col gap-2.5">
          <Tabs
            full
            size="sm"
            value={leftTab}
            onChange={setLeftTab}
            options={[
              { value: 'videos', label: '原片', badge: videos.length },
              { value: 'history', label: '记录', badge: tasks.length },
            ]}
          />

          {leftTab === 'videos' ? (
            <>
              {videos.length > 0 && (
                <Input
                  value={query}
                  onChange={setQuery}
                  prefix={<MagnifyingGlass size={14} />}
                  placeholder="搜索原片标题"
                  aria-label="搜索原片"
                  allowClear
                />
              )}
              {videos.length === 0 ? (
                <div className="studio-empty space-y-2">
                  <p>素材库还没有原片。</p>
                  <div className="flex flex-wrap justify-center gap-2 text-accent">
                    <Link to="/videos" className="hover:underline">上传素材</Link>
                    <Link to="/download" className="hover:underline">链接下载</Link>
                    <Link to="/record" className="hover:underline">直播录制</Link>
                  </div>
                </div>
              ) : visible.length === 0 ? (
                <p className="studio-empty">没有标题匹配的原片。</p>
              ) : (
                <div className="space-y-1" role="listbox" aria-label="素材库原片">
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
                        <span className="stage-thumb">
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
            </>
          ) : tasks.length === 0 ? (
            <p className="studio-empty">还没有出片记录。选一条原片点击右侧「生成抖音短视频」即可开始。</p>
          ) : (
            <div className="space-y-1.5" role="listbox" aria-label="出片记录">
              {tasks.map((task) => {
                const coverShort = task.result?.shorts?.find((short) => short.cover_url)
                const cover = coverShort?.cover_url
                const running = task.status === 'pending' || task.status === 'running'
                const title = taskSourceTitle(task, videos)
                const nativeHistory = task.input?.layout === 'original' || task.result?.layout === 'original'
                const historyRatio = nativeHistory ? previewAspect(coverShort?.width, coverShort?.height) : undefined
                return (
                  <div key={task.id} className="rounded-xl border border-line-soft bg-fill/50 p-1">
                    <Link to={editTaskPath(task)} className="stage-clip">
                      <span
                        className={`stage-thumb ${nativeHistory ? '' : 'is-tall'}`}
                        style={historyRatio ? { aspectRatio: historyRatio } : undefined}
                      >
                        {cover ? <img src={cover} alt="" /> : <b className="tnum">{Math.round(task.progress || 0)}%</b>}
                      </span>
                      <span className="stage-clip-text">
                        <strong>{title}</strong>
                        <em>{historyLabel(task)} · {formatRelative(task.created_at)}</em>
                      </span>
                    </Link>
                    {running && (
                      <div className="flex justify-end px-2 pb-1">
                        <Button size="sm" variant="text" icon={<StopCircle size={13} />} onClick={() => void cancel(task.id)}>
                          取消任务
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}
      canvas={
        selected?.file_url ? (
          <div className="flex h-full w-full flex-col gap-3">
            <div className="min-h-0 flex-1">
              <SourcePlayer src={selected.file_url} poster={selected.cover_url} width={selected.width} height={selected.height} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs text-white/80">
              <strong className="truncate font-medium text-white">{selected.title}</strong>
              <div className="flex items-center gap-3 text-[11px] text-white/60">
                <span className="tnum">{clock(selected.duration)}</span>
                {selected.width && selected.height && <span className="tnum">{selected.width}×{selected.height}</span>}
                {capabilityNotes.map((item) => (
                  <span key={item.id} className="hidden sm:inline">{item.summary}</span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 text-center text-white/60">
            <VideoCamera size={32} className="opacity-50" />
            <p className="text-sm">从左侧选择一条原片，画面会在此暗房舞台预览</p>
          </div>
        )
      }
      side={(
        <div className="space-y-4">
          <Tabs
            full
            size="sm"
            value={configTab}
            onChange={setConfigTab}
            options={[
              { value: 'basic', label: '基础配置' },
              { value: 'advanced', label: '高级与风格', badge: advancedCount > 0 ? advancedCount : undefined },
            ]}
          />

          {configTab === 'basic' ? (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-ink-2">想留下的内容（可选）</label>
                <TextArea
                  rows={3}
                  value={instruction}
                  maxLength={400}
                  onChange={setInstruction}
                  placeholder="留空则按口播密度与核心观点自动选段；也可指定如「只保留关于选择的讨论，生成 1 条」"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-ink-2">单条最长时长（秒）</label>
                  <div className="flex items-center gap-1">
                    {DURATION_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => { setMaxSeconds(preset); setMaxSecondsError('') }}
                        className={`tnum rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          maxSeconds === preset
                            ? 'bg-accent-soft text-accent'
                            : 'bg-fill text-ink-3 hover:bg-fill-deep hover:text-ink-1'
                        }`}
                      >
                        {preset}s
                      </button>
                    ))}
                  </div>
                </div>
                <Input
                  value={maxSeconds}
                  inputMode="numeric"
                  maxLength={2}
                  aria-label="单条最长秒数"
                  onChange={(val) => { setMaxSeconds(val.replace(/[^\d]/g, '').slice(0, 2)); setMaxSecondsError('') }}
                  placeholder="30"
                  suffix={<span className="text-xs">秒</span>}
                />
                {maxSecondsError
                  ? <p className="mt-1 text-xs text-danger" role="alert">{maxSecondsError}</p>
                  : <p className="mt-1 text-[11px] text-ink-4">这是时长上限，成片会自动收到完整句尾。</p>}
              </div>

              <div>
                <span className="mb-2 block text-xs font-medium text-ink-2">成片版式</span>
                <ChoiceCard value={layout} onChange={setLayout} options={LAYOUTS} columns={2} ariaLabel="成片版式" />
              </div>

              <div>
                <span className="mb-2 block text-xs font-medium text-ink-2">原片字幕策略</span>
                <ChoiceCard value={sourceCaptions} onChange={setSourceCaptions} options={CAPTION_SOURCES} columns={2} ariaLabel="原片字幕" />
                <p className="mt-1.5 text-[11px] text-ink-4">不会擦除原画面已有字幕；「还不确定」只出转写草稿。</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-line-soft bg-fill p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <strong className="block text-[13px] font-medium text-ink-1">文字与轻效果</strong>
                    <p className="mt-0.5 text-[11px] text-ink-3">控制烧录字幕样式、字效与画面淡入淡出。</p>
                  </div>
                  <Switch checked={textEnhance} onChange={setTextEnhance} label="使用文字与轻效果" />
                </div>
                {textEnhance && (
                  <div className="space-y-2.5 border-t border-line-soft pt-3">
                    <div>
                      <span className="mb-1 block text-[11px] text-ink-3">字幕样式</span>
                      <Select
                        value={textStyle || 'outline'}
                        onChange={(v) => setTextStyle(v as TextEnhanceOptions['style'])}
                        options={[
                          { value: 'outline', label: '白字描边' },
                          { value: 'yellow', label: '黄字描边' },
                          { value: 'plain', label: '纯白无描边' },
                        ]}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="mb-1 block text-[11px] text-ink-3">字效</span>
                        <Select
                          value={textMotion || 'none'}
                          onChange={(v) => setTextMotion(v as TextEnhanceOptions['emphasis'])}
                          options={[
                            { value: 'none', label: '不动' },
                            { value: 'fade', label: '淡入淡出' },
                            { value: 'pop', label: '轻微弹出' },
                          ]}
                        />
                      </div>
                      <div>
                        <span className="mb-1 block text-[11px] text-ink-3">画面转场</span>
                        <Select
                          value={textFade ? 'yes' : 'no'}
                          onChange={(v) => setTextFade(v === 'yes')}
                          options={[
                            { value: 'no', label: '不淡化' },
                            { value: 'yes', label: '首尾淡入淡出' },
                          ]}
                        />
                      </div>
                    </div>
                    <div>
                      <span className="mb-1 block text-[11px] text-ink-3">编辑旁注（非原话）</span>
                      <Input value={titleNote} maxLength={40} onChange={setTitleNote} placeholder="例如：仅保留核心观点" />
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-line-soft bg-fill p-3.5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <strong className="block text-[13px] font-medium text-ink-1">陈泽剪辑方式（实验）</strong>
                    <p className="mt-0.5 text-[11px] text-ink-3">自动识别事件单元并按个人栏目规则挑选候选。</p>
                  </div>
                  <Switch checked={chenzeStyle} onChange={setChenzeStyle} label="使用陈泽剪辑方式" />
                </div>
                {chenzeStyle && (
                  <div className="space-y-2.5 border-t border-line-soft pt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="mb-1 block text-[11px] text-ink-3">展示名</span>
                        <Input value={chenzeName} onChange={setChenzeName} placeholder="陈泽-" />
                      </div>
                      <div>
                        <span className="mb-1 block text-[11px] text-ink-3">抖音号</span>
                        <Input value={chenzeId} onChange={setChenzeId} placeholder="9896719." />
                      </div>
                    </div>
                    <div>
                      <span className="mb-1 block text-[11px] text-ink-3">已核本人主页链接</span>
                      <Input value={chenzeHome} onChange={setChenzeHome} placeholder="https://www.douyin.com/user/..." />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="mb-1 block text-[11px] text-ink-3">栏目</span>
                        <Select
                          value={chenzeColumn}
                          onChange={(v) => setChenzeColumn(v as '' | '综艺' | '评审' | '游戏' | '通用保真')}
                          options={CHENZE_COLUMNS}
                        />
                      </div>
                      <div>
                        <span className="mb-1 block text-[11px] text-ink-3">时长上限（秒）</span>
                        <Input value={chenzeLimit} onChange={setChenzeLimit} inputMode="decimal" placeholder="默认同基础" />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      sideFooter={(
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-ink-3">
            <span className="truncate font-medium text-ink-2">
              {LAYOUTS.find((item) => item.value === layout)?.title}
            </span>
            <span className="tnum shrink-0">上限 {maxSeconds || '—'} 秒 · 最多约 10 条</span>
          </div>
          <Button
            full
            variant="primary"
            icon={<Sparkle size={15} weight="fill" />}
            loading={starting}
            disabled={!selectedVideoId}
            onClick={() => void startProduce()}
          >
            生成抖音短视频
          </Button>
        </div>
      )}
    />
  )
}
