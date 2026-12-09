import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FilmStrip, Plus, Trash, ArrowClockwise, Stop, WarningCircle } from '@phosphor-icons/react'
import {
  cancelDramaProject,
  createDramaProject,
  deleteDramaProject,
  errorMessage,
  fetchDramaProjects,
  resumeDramaProject,
  type DramaProjectSummary,
} from '../api'
import { Alert, Button, Input, PageHeader, Panel, Progress, Select, Switch, TextArea, confirmDialog, toast } from '../ui'
import { usePolling } from '../hooks/usePolling'

const RATIOS = [
  { value: '9:16', label: '9:16 竖屏（抖音）' },
  { value: '16:9', label: '16:9 横屏' },
  { value: '3:4', label: '3:4 竖版' },
  { value: '1:1', label: '1:1 方形' },
]
const STYLE_OPTIONS = [
  { value: 'realistic', label: '写实 · 电影感' },
  { value: 'semi', label: '半写实 · 插画' },
  { value: 'anime', label: '日系动漫' },
  { value: 'guofeng', label: '国风工笔' },
]
const ATTEMPT_OPTIONS = [5, 8, 12, 20].map((n) => ({ value: String(n), label: `${n} 次` }))
const BOARD_OPTIONS = [
  { value: '1', label: '1 张（仅首帧）' },
  { value: '2', label: '2 张分镜图' },
  { value: '3', label: '3 张分镜图' },
  { value: '4', label: '4 张分镜图' },
]

const STATUS_LABEL: Record<string, string> = {
  pending: '排队中',
  running: '生成中',
  planned: '待开始',
  success: '已完成',
  failed: '已中断',
  cancelled: '已取消',
}

export function StatusTag({ status }: { status: string }) {
  const color = status === 'success'
    ? 'text-success bg-success/10'
    : status === 'failed'
      ? 'text-danger bg-danger/10'
      : status === 'running' || status === 'planned'
        ? 'text-accent bg-accent/10'
        : 'text-ink-3 bg-fill-deep'
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs ${color}`}>{STATUS_LABEL[status] || status}</span>
}

export default function AIDramaPage() {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [novel, setNovel] = useState('')
  const [aspectRatio, setAspectRatio] = useState('9:16')
  const [style, setStyle] = useState('realistic')
  const [burnSubtitles, setBurnSubtitles] = useState(false)
  const [maxAttempts, setMaxAttempts] = useState('8')
  const [storyboardFrames, setStoryboardFrames] = useState('3')
  const [creating, setCreating] = useState(false)
  const [projects, setProjects] = useState<DramaProjectSummary[]>([])
  const [loadError, setLoadError] = useState('')
  // 列表里展开查看的失败原因（默认只显示一个失败 icon，点 icon 才展开）
  const [errorOpenId, setErrorOpenId] = useState('')

  const loadProjects = useCallback(async () => {
    try {
      setProjects(await fetchDramaProjects())
      setLoadError('')
    } catch (error) {
      setLoadError(errorMessage(error))
    }
  }, [])

  useEffect(() => {
    void loadProjects()
  }, [loadProjects])

  const hasActiveProjects = projects.some((p) => !['completed', 'done', 'cancelled', 'failed', 'waiting_review'].includes(p.status))
  usePolling(loadProjects, hasActiveProjects ? 5000 : 15000)

  const submit = async () => {
    if (novel.trim().length < 200) {
      toast.error('请粘贴完整小说内容（至少 200 字）')
      return
    }
    setCreating(true)
    try {
      // 集数、每集镜头数、每镜时长都由 AI 规划，这里只传画幅/画风等生成偏好。
      const project = await createDramaProject({
        novel,
        title,
        aspect_ratio: aspectRatio,
        style,
        burn_subtitles: burnSubtitles,
        max_attempts: Number(maxAttempts),
        storyboard_frames: Number(storyboardFrames),
      })
      toast.success('短剧项目已创建，AI 正在规划分集分镜')
      setNovel('')
      setTitle('')
      // 创建成功后跳到结果页（全屏、无左侧导航）
      navigate(`/ai-drama/${project.id}`)
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setCreating(false)
    }
  }

  const action = async (kind: 'resume' | 'cancel' | 'delete', id: string) => {
    try {
      if (kind === 'resume') {
        await resumeDramaProject(id)
        toast.success('已从断点继续生成')
        // 续跑后直接跳到结果页看进度
        navigate(`/ai-drama/${id}`)
        return
      } else if (kind === 'cancel') {
        await cancelDramaProject(id)
        toast.success('已请求取消，产物保留可续跑')
      } else {
        const ok = await confirmDialog({
          title: '删除漫剧项目',
          content: '确定删除该项目？项目目录与成片都会被删除，此操作不可恢复。',
          okText: '删除',
          danger: true,
        })
        if (!ok) return
        await deleteDramaProject(id)
        toast.success('项目已删除')
      }
      loadProjects()
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <div>
      <PageHeader title="AI 短剧" desc="粘贴小说，先由 AI 生成集数与镜头规划，确认后再开始生成。" />
      {loadError && <Alert type="error" className="mb-4">{loadError}</Alert>}

      <Panel title="创建短剧">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(260px,0.6fr)]">
          <div className="space-y-4">
            <label className="field-label">剧名（可选，留空由 AI 命名）<Input value={title} onChange={setTitle} placeholder="例如：重生之我在京城当首富" /></label>
            <label className="field-label">完整小说内容（至少 200 字，当前 {novel.trim().length} 字）<TextArea value={novel} onChange={setNovel} rows={14} placeholder="粘贴完整小说。AI 会提取主要角色、建立外貌档案并拆分每集分镜。" /></label>
          </div>
          <div className="space-y-4">
            <label className="field-label">画幅<Select value={aspectRatio} onChange={setAspectRatio} options={RATIOS} /></label>
            <label className="field-label">画风<Select value={style} onChange={setStyle} options={STYLE_OPTIONS} /></label>
            <label className="field-label" title="单个生成步骤失败后的最大换 Key 重试次数，超限可断点续跑">单步重试上限<Select value={maxAttempts} onChange={setMaxAttempts} options={ATTEMPT_OPTIONS} /></label>
            <label className="field-label" title="每镜按剧情出几张连环画分镜图，第 1 张就是首帧图">每镜分镜图<Select value={storyboardFrames} onChange={setStoryboardFrames} options={BOARD_OPTIONS} /></label>
            <label className="flex items-center gap-2 text-xs text-ink-3"><Switch checked={burnSubtitles} onChange={setBurnSubtitles} label="烧录台词字幕" />烧录台词字幕</label>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
          <p className="max-w-2xl text-xs leading-5 text-ink-4">集数、镜头数和每镜时长由 AI 决定。提交后先查看规划，确认才正式生成；中断后可断点续跑。</p>
          <Button variant="primary" icon={<Plus size={16} />} loading={creating} onClick={submit}>生成短剧规划</Button>
        </div>
      </Panel>

      <section className="mt-7" aria-labelledby="drama-projects">
        <div className="mb-4 flex items-center justify-between"><h2 id="drama-projects" className="section-title">短剧项目</h2><span className="text-xs text-ink-4">{projects.length} 个</span></div>
        {projects.length === 0 ? <div className="vh-card"><p className="py-12 text-center text-xs text-ink-4">还没有项目，从上方粘贴小说开始。</p></div> : (
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.map((project) => (
              <Panel key={project.id} pad="sm" className="hover:border-line">
                <div role="button" tabIndex={0} onClick={() => navigate(`/ai-drama/${project.id}`)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); navigate(`/ai-drama/${project.id}`) } }}>
                  <div className="flex items-center gap-2"><FilmStrip size={20} className="shrink-0 text-accent" /><strong className="min-w-0 flex-1 truncate text-sm">{project.title || '未命名短剧'}</strong>{project.error && <button type="button" className="shrink-0 text-danger" title={project.error} aria-label="查看失败原因" onClick={(event) => { event.stopPropagation(); setErrorOpenId(errorOpenId === project.id ? '' : project.id) }}><WarningCircle size={16} weight="fill" /></button>}<span className="shrink-0"><StatusTag status={project.status} /></span></div>
                  <p className="mt-2 truncate text-xs text-ink-3">{project.options.episodes_count} 集 · {project.episodes.reduce((sum, episode) => sum + (episode.shots_total || 0), 0)} 镜 · {project.created_at}</p>
                  <div className="mt-3 flex items-center gap-2"><div className="min-w-0 flex-1"><Progress percent={(project.progress || 0) / 100} status={project.status === 'failed' ? 'error' : project.status === 'success' ? 'success' : 'normal'} /></div><span className="shrink-0 text-xs text-ink-3">{Math.round(project.progress || 0)}%</span></div>
                  <div className="mt-3 flex items-center gap-1.5" onClick={(event) => event.stopPropagation()}>
                    {(project.status === 'failed' || project.status === 'cancelled') && <Button size="sm" icon={<ArrowClockwise size={14} />} onClick={() => action('resume', project.id)}>继续</Button>}
                    {(project.status === 'running' || project.status === 'pending') && <Button size="sm" variant="ghost" icon={<Stop size={14} />} onClick={() => action('cancel', project.id)}>取消</Button>}
                    <Button size="sm" variant="text" icon={<Trash size={14} />} aria-label="删除项目" className="ml-auto" onClick={() => action('delete', project.id)} />
                  </div>
                </div>
                {project.error && errorOpenId === project.id && <p className="mt-2 rounded-lg bg-danger-soft p-2 text-xs leading-relaxed text-danger">{project.error}</p>}
              </Panel>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
