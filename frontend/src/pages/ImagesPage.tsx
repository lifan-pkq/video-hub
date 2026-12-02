import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DownloadSimple, ImageSquare, MagnifyingGlass, Sparkle, Trash, UploadSimple } from '@phosphor-icons/react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  deleteAIImage,
  errorMessage,
  fetchAIImages,
  formatSize,
  uploadAIImage,
  type AIImageAsset,
} from '../api'
import { Button, EmptyState, Input, Modal, PageHeader, confirmDialog, toast } from '../ui'
import RequestState from '../ui/RequestState'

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
      toast.success(`已加入 ${list.length} 张图片`)
    } catch (error) {
      toast.error(`上传失败：${errorMessage(error)}`)
    } finally {
      setUploading(false)
    }
  }

  const remove = async (image: AIImageAsset) => {
    const ok = await confirmDialog({ title: '删除图片素材？', content: '只删除这张图片，不影响已经生成的视频。', okText: '删除图片', danger: true })
    if (!ok) return
    try {
      await deleteAIImage(image.id)
      setImages((items) => items.filter((item) => item.id !== image.id))
      setActiveId(null)
      toast.success('图片已删除')
    } catch (error) {
      toast.error(`删除失败：${errorMessage(error)}`)
    }
  }

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    if (!keyword) return images
    return images.filter((image) => `${image.title} ${image.filename} ${image.prompt || ''}`.toLowerCase().includes(keyword))
  }, [images, search])

  const active = filtered.find((image) => image.id === activeId) || null

  return (
    <>
      <PageHeader
        title="图片素材库"
        desc="下载的图集原图、AI 生成图和上传的参考图。点击图片可预览与下载。"
        extra={(
          <>
            <Link to="/ai-media"><Button variant="ghost" icon={<Sparkle size={16} />}>生成图片</Button></Link>
            <Button variant="primary" icon={<UploadSimple size={16} />} loading={uploading} onClick={() => inputRef.current?.click()}>上传图片</Button>
            <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={(event) => { void upload(event.target.files); event.currentTarget.value = '' }} />
          </>
        )}
      />

      <RequestState error={loadError} hasData={hasData} loading={loading} onRetry={load} className="mb-4" />

      {images.length > 0 && (
        <div className="filter-bar">
          <Input className="max-w-xl flex-1" prefix={<MagnifyingGlass size={16} />} value={search} onChange={setSearch} placeholder="搜索标题或提示词" aria-label="搜索图片" allowClear />
          <span className="self-center text-xs text-ink-4">{filtered.length} / {images.length}</span>
        </div>
      )}

      <div
        className={`rounded-2xl transition-colors ${over ? 'bg-accent-soft outline outline-2 outline-accent' : ''}`}
        onDragOver={(event) => { event.preventDefault(); setOver(true) }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false) }}
        onDrop={(event) => { event.preventDefault(); setOver(false); void upload(event.dataTransfer.files) }}
      >
        {over && <p className="mb-3 text-center text-sm text-accent">松开鼠标，把图片加入素材库</p>}
        {loading && !hasData ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="skeleton aspect-square" />)}</div>
        ) : filtered.length ? (
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 xl:grid-cols-4" aria-label="图片素材">
            {filtered.map((image) => (
              <button key={image.id} type="button" className="asset-card text-left" onClick={() => setActiveId(image.id)} aria-label={`预览 ${image.title || '图片素材'}`}>
                <span className="asset-thumb aspect-square"><ImageSquare className="asset-fallback" size={28} /><img src={image.url} alt="" loading="lazy" onError={(event) => { event.currentTarget.style.display = 'none' }} /></span>
                <span className="block px-1 pb-1 pt-3">
                  <strong className="block truncate text-[13px] font-medium text-ink-1">{image.title || '图片素材'}</strong>
                  <span className="mt-1 block text-[11px] text-ink-4">{formatSize(image.size)}</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="vh-card border-dashed">
            <EmptyState
              icon={<ImageSquare size={27} />}
              title={images.length === 0 ? '从第一张图片开始' : '没有匹配的图片'}
              desc={images.length === 0 ? '点击上传，或把 PNG、JPG、WebP 图片拖到这里。单张不超过 20MB。' : '换个关键词，或清空搜索。'}
              action={images.length === 0 ? <Button variant="primary" icon={<UploadSimple size={15} />} onClick={() => inputRef.current?.click()}>选择图片</Button> : <Button variant="ghost" onClick={() => setSearch('')}>清空搜索</Button>}
            />
          </div>
        )}
      </div>

      <Modal
        open={!!active}
        onClose={() => setActiveId(null)}
        title={active?.title || '图片预览'}
        width={1000}
        fitViewport
        footer={active ? <><Button variant="ghost" onClick={() => setActiveId(null)}>关闭</Button><Link to={`/ai-media?image=${active.id}`}><Button variant="primary" icon={<Sparkle size={15} />}>用作参考</Button></Link></> : undefined}
      >
        {active && (
          <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.5fr)_minmax(220px,0.6fr)]">
            <img src={active.url} alt={active.title || '图片素材'} className="max-h-[65vh] min-h-0 w-full rounded-xl bg-black object-contain" />
            <div>
              <p className="text-xs text-ink-4">{active.filename} · {formatSize(active.size)}</p>
              {active.prompt ? <div className="mt-4"><h3 className="text-xs font-medium text-ink-3">生成提示词</h3><p className="mt-2 whitespace-pre-wrap text-[13px] leading-6 text-ink-2">{active.prompt}</p></div> : <p className="mt-4 text-[13px] text-ink-3">这张图片没有保存提示词。</p>}
              <div className="mt-5 flex flex-wrap gap-2">
                <a href={active.download_url} download><Button icon={<DownloadSimple size={15} />}>下载图片</Button></a>
                <Button variant="text" className="text-danger" icon={<Trash size={14} />} onClick={() => void remove(active)}>删除</Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
