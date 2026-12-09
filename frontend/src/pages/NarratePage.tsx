import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  createNarration,
  errorMessage,
  fetchHealth,
  fetchVideos,
  formatDuration,
  renderNarration,
  saveNarrationScript,
  type CapabilityStatus,
  type NarrationBeat,
  type Video,
} from '../api'
import { Button, EmptyState, Input, toast } from '../ui'
import RequestState from '../ui/RequestState'
import { SourcePlayer, WorkbenchLayout } from '../components/WorkbenchLayout'

export default function NarratePage() {
  const [videos, setVideos] = useState<Video[]>([])
  const [videoId, setVideoId] = useState<number | null>(null)
  const [target, setTarget] = useState('30')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [taskId, setTaskId] = useState('')
  const [beats, setBeats] = useState<NarrationBeat[]>([])
  const [reviewed, setReviewed] = useState(false)
  const [rendered, setRendered] = useState(false)
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [asrNote, setAsrNote] = useState<CapabilityStatus | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    void Promise.all([fetchVideos(), fetchHealth().catch(() => null)])
      .then(([list, health]) => {
        setVideos(list)
        setVideoId((current) => current ?? list[0]?.id ?? null)
        setAsrNote(health?.capabilities?.find((item) => item.id === 'asr') || null)
        setLoadError(null)
      })
      .catch((error) => setLoadError(errorMessage(error)))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { load() }, [load])

  const seconds = Number(target)
  const valid = Number.isInteger(seconds) && seconds >= 5 && seconds <= 180

  async function draft() {
    if (!videoId || !valid) {
      toast.error(videoId ? '目标时长请填 5 到 180 的整数秒' : '先选一条素材库里的原片')
      return
    }
    setBusy('draft')
    try {
      const task = await createNarration(videoId, seconds)
      setTaskId(task.id)
      setBeats(task.result?.beats || [])
      setReviewed(false)
      setRendered(false)
      setNote(task.message || '请核对短句后再渲染。')
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy('')
    }
  }

  async function approve() {
    if (!taskId) return
    setBusy('review')
    try {
      const task = await saveNarrationScript(taskId, beats)
      setBeats(task.result?.beats || [])
      setReviewed(true)
      setNote(task.message || '文稿已审核。')
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy('')
    }
  }

  async function render() {
    if (!reviewed) {
      toast.error('先审核文稿，再渲染原声')
      return
    }
    setBusy('render')
    try {
      const task = await renderNarration(taskId)
      setRendered(true)
      setNote(task.message || '原声成片已生成。')
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      setBusy('')
    }
  }

  const selected = videos.find((video) => video.id === videoId) || null

  return (
    <WorkbenchLayout
      title="口播解说"
      subtitle="只使用素材库里的原声。先出短句文稿，审核后才渲染，不重新下载，也不走智能剪辑。"
      listLabel="原片"
      listCount={videos.length}
      player={Boolean(selected?.file_url) && beats.length === 0}
      banner={<RequestState error={loadError} hasData={videos.length > 0} loading={loading} onRetry={load} />}
      list={videos.length === 0 ? (
        <p className="studio-empty">素材库还是空的。</p>
      ) : (
        <div role="listbox" aria-label="原片">
          {videos.map((video) => (
            <button
              key={video.id}
              type="button"
              role="option"
              aria-selected={video.id === videoId}
              className={`stage-clip ${video.id === videoId ? 'is-on' : ''}`}
              onClick={() => setVideoId(video.id)}
            >
              <span className="stage-clip-text">
                <strong>{video.title}</strong>
                <em>{formatDuration(video.duration)}</em>
              </span>
            </button>
          ))}
        </div>
      )}
      canvas={!loading && videos.length === 0 && !loadError ? (
        <EmptyState title="素材库还是空的" desc="先把原片放进素材库，再回来写解说。" action={<Link to="/videos">去素材库</Link>} />
      ) : beats.length > 0 ? (
        <div className="mx-auto w-full max-w-2xl space-y-2.5">
          {beats.map((beat, index) => (
            <div key={beat.id || index} className="flex items-center gap-2.5">
              <span className="tnum flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-fill text-xs font-medium text-ink-3">
                {index + 1}
              </span>
              <Input
                className="flex-1"
                value={beat.text}
                aria-label={`第${index + 1}句`}
                onChange={(text) => {
                  setReviewed(false)
                  setBeats((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, text } : item))
                }}
              />
            </div>
          ))}
          {note && <p className="pt-1 text-xs text-ink-3">{note}</p>}
        </div>
      ) : selected?.file_url ? (
        <SourcePlayer src={selected.file_url} poster={selected.cover_url} width={selected.width} height={selected.height} />
      ) : (
        <p className="studio-empty">选一条原片后，可以在这里看画面，文稿生成后会替换成可改的句子。</p>
      )}
      side={(
        <div className="space-y-3.5">
          {asrNote && <p className="studio-fine">{asrNote.summary} {asrNote.next}</p>}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-ink-2">目标时长（秒）</label>
            <Input
              value={target}
              inputMode="numeric"
              maxLength={3}
              aria-label="解说目标时长"
              suffix={<span className="text-xs">秒</span>}
              onChange={(val) => setTarget(val.replace(/[^\d]/g, '').slice(0, 3))}
            />
          </div>
          <Button full variant="primary" loading={busy === 'draft'} disabled={!videoId} onClick={() => void draft()}>
            生成文稿
          </Button>
          {beats.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-line-soft pt-3">
              <Button full variant="secondary" loading={busy === 'review'} onClick={() => void approve()}>确认文稿</Button>
              <Button full variant="primary" loading={busy === 'render'} disabled={!reviewed} onClick={() => void render()}>渲染原声</Button>
              {rendered && taskId && (
                <a className="block text-center text-xs font-medium text-accent hover:underline" href={`/api/narrate/tasks/${taskId}/file`}>
                  下载渲染成品
                </a>
              )}
            </div>
          )}
          {note && beats.length === 0 && <p className="text-xs text-ink-3">{note}</p>}
        </div>
      )}
    />
  )
}
