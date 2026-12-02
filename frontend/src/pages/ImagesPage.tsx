import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DownloadSimple, ImageSquare, Sparkle, Trash, UploadSimple } from '@phosphor-icons/react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  deleteAIImage,
  errorMessage,
  fetchAIImages,
  formatSize,
  uploadAIImage,
  type AIImageAsset,
} from '../api'
import { Button, EmptyState, Input, confirmDialog, toast } from '../ui'
import RequestState from '../ui/RequestState'
import { WorkbenchLayout } from '../components/WorkbenchLayout'

export default function ImagesPage() {
  const [searchParams] = useSearchParams()
  const [images, setImages] = useState<AIImageAsset[]>([])
  const [loading, setLoading] = useState(true)
  const [hasData, setHasData] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [over, setOver] = useState(false)
  const [search, setSearch] = useState(() => searchParams.get('q') ?? '')
  const [activeId, setActiveId] = useState<number | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setImages(await fetchAIImages())
      setHasData(true)
      setLoadError(null)
    } catch (error) {
      setLoadError(errorMessage(error))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    const query = searchParams.get('q')
    if (query !== null) setSearch(query)
  }, [searchParams])

  const upload = async (files: FileList | File[] | null) => {
    const list = files ? Array.from(files) : []
    if (!list.length) return
    setUploading(true)
    try {
      for (const file of list) await uploadAIImage(file, file.name)
      await load()
      toast.success('图片已加入图片素材')
    } catch (error) {
      toast.error('上传失败：' + errorMessage(error))
    } finally {
      setUploading(false)
    }
  }

  const remove = async (image: AIImageAsset) => {
    const ok = await confirmDialog({ title: '删除图片素材？', content: '只删除这张图片，不影响已经生成的视频。', okText: '删除', danger: true })
    if (!ok) return
    try {
      await deleteAIImage(image.id)
      setImages((items) => items.filter((item) => item.id !== image.id))
      setActiveId(null)
      toast.success('已删除')
    } catch (error) {
      toast.error('删除失败：' + errorMessage(error))
    }
  }

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    if (!keyword) return images
    return images.filter((image) => `${image.title} ${image.filename} ${image.prompt || ''}`.toLowerCase().includes(keyword))
  }, [images, search])

  const active = filtered.find((image) => image.id === activeId) || filtered[0] || null

  return (
    <WorkbenchLayout
      title="图片素材"
      subtitle="下载的图集原图、生成图和上传的参考图都在这里。可以预览，也可以逐张下载。"
      listLabel="图片"
      listCount={filtered.length}
      extra={
        <>
          <Link to="/ai-media"><Button variant="ghost" icon={<Sparkle size={15} />}>去生成</Button></Link>
          <Button icon={<UploadSimple size={15} />} loading={uploading} onClick={() => inputRef.current?.click()}>上传图片</Button>
          <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { void upload(event.target.files); event.currentTarget.value = '' }} />
        </>
      }
      banner={<RequestState error={loadError} hasData={hasData} loading={loading} onRetry={load} />}
      list={(
        <div className="stage-stack">
          <Input value={search} onChange={setSearch} placeholder="搜索标题或提示词" allowClear />
          {loading && !hasData ? <p className="studio-empty">正在读取</p> : filtered.length === 0 ? (
            <p className="studio-empty">{images.length === 0 ? '还没有图片' : '没有匹配的图片'}</p>
          ) : (
            <div role="listbox" aria-label="图片">
              {filtered.map((image) => (
                <button
                  key={image.id}
                  type="button"
                  role="option"
                  aria-selected={image.id === active?.id}
                  className={`stage-clip ${image.id === active?.id ? 'is-on' : ''}`}
                  onClick={() => setActiveId(image.id)}
                >
                  <span className="stage-thumb is-square"><img src={image.url} alt="" /></span>
                  <span className="stage-clip-text">
                    <strong>{image.title || '图片素材'}</strong>
                    <em>{formatSize(image.size)}</em>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      canvas={active ? (
        <div
          className="stage-preview"
          onDragOver={(event) => { event.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { event.preventDefault(); setOver(false); void upload(event.dataTransfer.files) }}
        >
          <img src={active.url} alt={active.title || '图片素材'} style={over ? { outline: '2px solid var(--accent)' } : undefined} />
        </div>
      ) : (
        <div
          className={'stage-preview rounded-2xl border border-dashed ' + (over ? 'border-accent bg-accent-soft' : 'border-line')}
          onDragOver={(event) => { event.preventDefault(); setOver(true) }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { event.preventDefault(); setOver(false); void upload(event.dataTransfer.files) }}
        >
          <EmptyState
            icon={<ImageSquare size={26} />}
            title={images.length === 0 ? '还没有图片素材' : '没有匹配的图片'}
            desc={images.length === 0 ? '可以从下载页粘贴图文链接，或去 AI 素材生成后保存，也可以直接把图片拖到这里。' : '换个关键词，或清空搜索。'}
            action={images.length === 0 ? <Link to="/ai-media"><Button size="sm">去生成图片</Button></Link> : <Button size="sm" variant="ghost" onClick={() => setSearch('')}>清空搜索</Button>}
          />
        </div>
      )}
      side={active ? (
        <div className="stage-stack">
          <div className="studio-copy">
            <h2>{active.title || '图片素材'}</h2>
            <p className="studio-fine">{formatSize(active.size)}</p>
            {active.prompt ? <p className="studio-desc">{active.prompt}</p> : <p className="studio-fine">没有提示词。可以把图片拖到中间预览区继续上传。</p>}
            <div className="studio-actions">
              <Link to={`/ai-media?image=${active.id}`}><Button variant="primary" icon={<Sparkle size={14} />}>用作参考</Button></Link>
              <div className="studio-action-row">
                <a href={active.download_url} download><Button icon={<DownloadSimple size={14} />}>下载</Button></a>
                <Button variant="ghost" icon={<Trash size={14} />} onClick={() => void remove(active)}>删除</Button>
              </div>
            </div>
          </div>
          <p className="studio-fine">PNG / JPG / WebP，单张不超过 20MB。拖到中间即可上传。</p>
        </div>
      ) : (
        <p className="studio-empty">选中一张图片后，下载、删除和用作参考会出现在这里。</p>
      )}
    />
  )
}
