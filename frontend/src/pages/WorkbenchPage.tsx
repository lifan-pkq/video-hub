import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { DownloadSimple, FilmSlate, Gif, Package, VideoCamera } from '@phosphor-icons/react'
import { errorMessage, fetchVideos, formatDuration, formatRelative, type Video } from '../api'
import { Button, EmptyState } from '../ui'
import RequestState from '../ui/RequestState'
import { SourcePlayer, WorkbenchLayout } from '../components/WorkbenchLayout'

export default function WorkbenchPage() {
  const navigate = useNavigate()
  const [videos, setVideos] = useState<Video[]>([])
  const [loading, setLoading] = useState(true)
  const [hasData, setHasData] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activeId, setActiveId] = useState<number | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setVideos(await fetchVideos())
      setHasData(true)
      setError(null)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])
  const recent = videos.slice(0, 12)
  const active = recent.find((video) => video.id === activeId) || recent[0] || null

  return (
    <WorkbenchLayout
      title="创作工作台"
      subtitle="从最近的素材直接进入剪辑或导出。这里不再重复概览页。"
      back={[{ to: '/', label: '返回概览' }]}
      extra={<Link to="/videos"><Button variant="ghost">全部素材</Button></Link>}
      listLabel="最近素材"
      listCount={recent.length}
      player={Boolean(active?.file_url)}
      banner={<RequestState error={error} hasData={hasData} loading={loading} onRetry={load} />}
      list={recent.length === 0 ? (
        <p className="studio-empty">还没有视频。下载、录制或上传一条原片后，可以从这里接着做。</p>
      ) : (
        <div role="listbox" aria-label="最近素材">
          {recent.map((video) => (
            <button
              key={video.id}
              type="button"
              role="option"
              aria-selected={video.id === active?.id}
              className={`stage-clip ${video.id === active?.id ? 'is-on' : ''}`}
              onClick={() => setActiveId(video.id)}
            >
              <span className="stage-thumb is-native">
                {video.cover_url ? <img src={video.cover_url} alt="" /> : <b>{video.title.slice(0, 1)}</b>}
              </span>
              <span className="stage-clip-text">
                <strong>{video.title}</strong>
                <em>{formatDuration(video.duration)} · {formatRelative(video.created_at)}</em>
              </span>
            </button>
          ))}
        </div>
      )}
      canvas={active?.file_url ? (
        <SourcePlayer src={active.file_url} poster={active.cover_url} width={active.width} height={active.height} />
      ) : (
        <EmptyState icon={<VideoCamera size={24} />} title="还没有视频" desc="下载、录制或上传一条原片，就可以从这里进剪辑或导出。" action={<Link to="/videos"><Button size="sm">去素材库</Button></Link>} />
      )}
      side={(
        <div className="stage-stack">
          {active ? (
            <div className="studio-copy">
              <h2>{active.title}</h2>
              <p className="studio-fine">{formatDuration(active.duration)} · {formatRelative(active.created_at)}</p>
              <div className="studio-actions">
                <Button variant="primary" onClick={() => navigate('/edit', { state: { videoIds: [active.id] } })}>智能剪辑</Button>
                <div className="studio-action-row">
                  <Link to={`/export?video=${active.id}`}><Button variant="ghost">导出</Button></Link>
                  <Link to={`/motion?video=${active.id}`}><Button variant="ghost">转动图</Button></Link>
                </div>
              </div>
            </div>
          ) : (
            <p className="studio-empty">选中素材后，剪辑、导出和转动图会出现在这里。</p>
          )}
          <Link to="/edit" className="vh-card flex items-center gap-3 p-3 hover:border-accent"><FilmSlate size={20} /><span><strong className="block text-sm text-ink-1">智能剪辑</strong><small className="text-ink-3">一键生成抖音竖屏短视频</small></span></Link>
          <Link to="/export" className="vh-card flex items-center gap-3 p-3 hover:border-accent"><Package size={20} /><span><strong className="block text-sm text-ink-1">封面与导出</strong><small className="text-ink-3">给成片做封面和套装</small></span></Link>
          <Link to="/motion" className="vh-card flex items-center gap-3 p-3 hover:border-accent"><Gif size={20} /><span><strong className="block text-sm text-ink-1">视频转动图</strong><small className="text-ink-3">把片段做成 GIF 或 WebP</small></span></Link>
          <Link to="/download" className="vh-card flex items-center gap-3 p-3 hover:border-accent"><DownloadSimple size={20} /><span><strong className="block text-sm text-ink-1">下载素材</strong><small className="text-ink-3">链接解析后进入素材库</small></span></Link>
        </div>
      )}
    />
  )
}
