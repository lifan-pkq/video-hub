import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { DownloadSimple, Package, VideoCamera } from '@phosphor-icons/react'
import { errorMessage, fetchVideos, formatSize, type Video } from '../api'
import { cancelExport, createExport, exportFileUrl, getExport, selectExport, type ExportManifest } from '../exports'
import { MotionStudio } from './MotionPage'
import { Alert, Button, EmptyState, Input, PageHeader, Panel, Progress, Segment, Select, toast } from '../ui'

const EXPORT_POLL_INTERVAL = 3000

export default function ExportPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const [videos, setVideos] = useState<Video[]>([])
  const [videosReady, setVideosReady] = useState(false)
  const [videoId, setVideoId] = useState('')
  const [manifest, setManifest] = useState<ExportManifest | null>(null)
  const [task, setTask] = useState<ExportManifest | null>(null)
  const [exportId, setExportId] = useState('')
  const [selectedTitle, setSelectedTitle] = useState('')

  useEffect(() => {
    const stateId = (location.state as { videoId?: number } | null)?.videoId
    void fetchVideos().then((rows) => {
      setVideos(rows)
      const requested = searchParams.get('video') || (stateId ? String(stateId) : '')
      const matched = requested && rows.some((item) => item.id === Number(requested))
      setVideoId(matched ? requested : '')
      setVideosReady(true)
    }).catch((error) => {
      setVideosReady(true)
      toast.error('视频库加载失败：' + errorMessage(error))
    })
  }, [searchParams, location.state])

  // 导出在服务端后台进行：拿到 export_id 后轮询到终态，成功才展示下载 UI。
  useEffect(() => {
    if (!exportId) return
    let disposed = false
    let timer = 0
    const tick = async () => {
      try {
        const result = await getExport(exportId)
        if (disposed) return
        setTask(result)
        if (result.status === 'success') {
          setManifest(result)
          if (result.selected_title) setSelectedTitle(result.selected_title)
          toast.success('整套成片已生成')
        } else if (result.status === 'failed') {
          toast.error('导出失败：' + (result.error || '未知错误'))
        } else if (result.status === 'cancelled') {
          toast.success('导出已取消')
        } else {
          timer = window.setTimeout(tick, EXPORT_POLL_INTERVAL)
        }
      } catch {
        if (disposed) return
        timer = window.setTimeout(tick, EXPORT_POLL_INTERVAL * 2)
      }
    }
    void tick()
    return () => {
      disposed = true
      window.clearTimeout(timer)
    }
  }, [exportId])

  const create = async () => {
    if (!videoId) return
    setManifest(null)
    setTask(null)
    setExportId('')
    try {
      const result = await createExport(Number(videoId))
      setTask(result)
      setExportId(result.export_id)
    } catch (error) {
      toast.error('导出失败：' + errorMessage(error))
    }
  }

  const choose = async (cover: string, title = selectedTitle) => {
    if (!manifest) return
    try {
      setManifest(await selectExport(manifest.export_id, cover, title))
    } catch (error) {
      toast.error('保存选择失败：' + errorMessage(error))
    }
  }

  const running = task?.status === 'running'
  const fileEntries = manifest ? Object.entries({
    landscape: '横屏 16:9',
    portrait: '主体跟拍竖屏 9:16',
    square: '方形 1:1',
    without_subtitles: '无字幕母版',
    srt: 'SRT 字幕',
    titles: '标题与简介 JSON',
  }).filter(([key]) => Boolean(manifest.files[key as keyof ExportManifest['files']])) : []

  const tab = searchParams.get('tab') === 'motion' ? 'motion' : 'pack'
  const setTab = (value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value === 'motion') next.set('tab', 'motion')
    else next.delete('tab')
    setSearchParams(next)
  }

  const tabSwitch = (
    <Segment
      value={tab}
      onChange={setTab}
      options={[{ value: 'pack', label: '封面套装' }, { value: 'motion', label: '转动图' }]}
    />
  )
  if (tab === 'motion') {
    return <MotionStudio toolbar={tabSwitch} trackInUrl={false} />
  }
  const selected = videos.find((video) => String(video.id) === videoId) || null

  return (
    <div>
      <PageHeader title="封面与导出" desc="选择一条已入库视频，生成多画幅、字幕和封面，再下载整套 ZIP。" extra={tabSwitch} />

      <Panel title="选择成片">
        {!videosReady ? <p className="py-4 text-xs text-ink-4">正在读取素材库</p> : videos.length === 0 ? (
          <EmptyState icon={<VideoCamera size={26} />} title="还没有可导出的视频" desc="先把成片放进素材库，再回来打包。" action={<Link to="/videos"><Button size="sm">去素材库</Button></Link>} />
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <label className="field-label min-w-[240px] flex-1">要导出的视频<Select value={videoId} onChange={(value) => { setVideoId(value); setManifest(null); setTask(null) }} placeholder="选择一条成片" options={[{ value: '', label: '请选择视频' }, ...videos.map((video) => ({ value: String(video.id), label: video.title }))]} /></label>
            <Button variant="primary" icon={<Package size={16} />} loading={running} disabled={!videoId} onClick={() => void create()}>生成整套成片</Button>
          </div>
        )}
        {selected && <p className="mt-3 text-xs text-ink-4">{selected.title} · {formatSize(selected.size)}</p>}
      </Panel>

      {(running || task?.status === 'cancelled' || task?.status === 'failed') && (
        <Panel title="生成状态" className="mt-5">
          {running ? <><Alert type="info">导出已在后台进行{task?.label ? `：${task.label}` : ''}，可以离开本页。</Alert><div className="mt-4"><Progress percent={Math.max(0.04, Math.min(0.98, (task?.progress || 8) / 100))} /></div></> : task?.status === 'cancelled' ? <Alert type="warning">导出已取消。</Alert> : <Alert type="error">导出失败：{task?.error || '未知错误'}</Alert>}
          <div className="mt-4 flex gap-2">{(task?.status === 'cancelled' || task?.status === 'failed') && <Button size="sm" onClick={() => void create()}>再试一次</Button>}{running && exportId && <Button size="sm" variant="ghost" onClick={() => { void cancelExport(exportId).then(setTask).catch((error) => toast.error(errorMessage(error))) }}>取消导出</Button>}</div>
        </Panel>
      )}

      {!manifest && !running && !task && videoId && <div className="vh-card mt-5"><EmptyState icon={<Package size={26} />} title="准备生成导出套装" desc="点击上方“生成整套成片”，完成后在这里选择封面、标题并下载。" /></div>}

      {manifest && (
        <div className="mt-5 space-y-5">
          <Alert type="success">导出完成 · ZIP {formatSize(manifest.archive_size || 0)}</Alert>
          <Panel title="选择封面" extra={<a href={manifest.download_url} className="inline-flex items-center gap-1 text-xs text-accent"><DownloadSimple size={14} />下载整套 ZIP</a>}>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {(manifest.files.covers || []).map((cover) => (
                <button key={cover} type="button" onClick={() => void choose(cover)} className={`rounded-xl border p-2 text-left ${manifest.selected_cover === cover ? 'border-accent bg-accent-soft' : 'border-line-soft'}`}>
                  <img src={exportFileUrl(manifest.export_id, cover)} alt="候选封面" className="aspect-video w-full rounded-lg object-cover" />
                  <span className={`mt-2 block px-1 pb-1 text-xs ${manifest.selected_cover === cover ? 'text-accent' : 'text-ink-3'}`}>{manifest.selected_cover === cover ? '✓ 当前封面' : '使用这张封面'}</span>
                </button>
              ))}
            </div>
          </Panel>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.75fr)]">
            <Panel title="标题与简介">
              <div className="grid gap-3">
                {(manifest.title_options || []).map((item) => (
                  <button key={item.kind} type="button" onClick={() => { setSelectedTitle(item.title); void choose(manifest.selected_cover, item.title) }} className={`rounded-xl border p-3 text-left ${selectedTitle === item.title ? 'border-accent bg-accent-soft' : 'border-line-soft bg-fill'}`}>
                    <strong className="text-[13px] text-ink-1">{item.title}</strong><p className="mt-2 text-xs leading-5 text-ink-4">{item.description}</p>
                  </button>
                ))}
              </div>
              <label className="field-label mt-4">最终标题<Input value={selectedTitle} onChange={setSelectedTitle} onBlur={() => void choose(manifest.selected_cover)} /></label>
            </Panel>
            <Panel title="套装内容">
              <div className="grid gap-2 text-xs text-ink-3">
                {fileEntries.map(([key, label]) => <a key={key} href={exportFileUrl(manifest.export_id, manifest.files[key as keyof ExportManifest['files']] as string)} className="flex items-center justify-between rounded-lg border border-line-soft bg-fill px-3 py-2.5 hover:border-accent"><span>{label}</span><DownloadSimple size={13} /></a>)}
              </div>
              {!manifest.files.without_subtitles && manifest.without_subtitles_note && <p className="mt-3 text-xs text-ink-4">{manifest.without_subtitles_note}</p>}
              <a href={manifest.download_url} className="mt-4 block"><Button variant="primary" full icon={<DownloadSimple size={15} />}>下载整套 ZIP</Button></a>
            </Panel>
          </div>
        </div>
      )}
    </div>
  )
}
