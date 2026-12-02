import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from '@phosphor-icons/react'
import { DownloadSimple, UploadSimple } from '@phosphor-icons/react'
import { createBatchDownload, errorDetail, uploadVideo, type Video } from '../api'
import { Button, Dropzone, PageHeader, Panel, ProblemAlert, StepBar, TextArea, toast } from '../ui'

type Source = 'upload' | 'link'

export default function ImportWizardPage() {
  const [step, setStep] = useState(0)
  const [source, setSource] = useState<Source | null>(null)
  const [text, setText] = useState('')
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [problem, setProblem] = useState<{ message: string; action: string } | null>(null)
  const [uploaded, setUploaded] = useState<Video | null>(null)
  const [taskCount, setTaskCount] = useState(0)

  const choose = (next: Source) => {
    setSource(next)
    setProblem(null)
    setStep(1)
  }

  const onFile = async (file: File) => {
    setUploading(true)
    setProgress(0)
    setProblem(null)
    try {
      const video = await uploadVideo(file, file.name.replace(/\.[^.]+$/, ''), setProgress)
      setUploaded(video)
      setStep(2)
      toast.success(`已入库「${video.title}」`)
    } catch (error) {
      setProblem(errorDetail(error))
    } finally {
      setUploading(false)
    }
  }

  const submitLinks = async () => {
    const links = text.split('\n').map((line) => line.trim()).filter(Boolean)
    if (!links.length) {
      setProblem({ message: '还没有可导入的链接。', action: '每行粘贴一条以 http 开头的视频或图文链接。' })
      return
    }
    setSubmitting(true)
    setProblem(null)
    try {
      const result = await createBatchDownload(links)
      setTaskCount(result.count)
      setStep(2)
      toast.success(`已提交 ${result.count} 个下载，可到任务中心看进度`)
    } catch (error) {
      setProblem(errorDetail(error))
    } finally {
      setSubmitting(false)
    }
  }

  const reset = () => {
    setStep(0)
    setSource(null)
    setText('')
    setUploaded(null)
    setTaskCount(0)
    setProblem(null)
  }

  const steps = [
    { id: 0, label: '选择来源', desc: '上传或链接' },
    { id: 1, label: '导入', desc: source === 'link' ? '提交下载' : '上传文件' },
    { id: 2, label: '下一步', desc: '去剪辑或看任务' },
  ]

  return (
    <div className="mx-auto max-w-4xl">
      <Link to="/videos" className="mb-4 inline-flex items-center gap-1.5 text-xs text-ink-3 hover:text-accent"><ArrowLeft size={14} /> 返回素材库</Link>
      <PageHeader title="导入素材" desc="本地原片直接入库；分享链接交给下载队列。" />
      <StepBar steps={steps.map((item) => ({ label: item.label, desc: item.desc, state: item.id < step ? 'done' : item.id === step ? 'current' : 'todo' }))} />
      {problem && <ProblemAlert className="mb-4" message={problem.message} action={problem.action} />}

      <Panel>
        {step === 0 && (
          <div>
            <div className="mb-5"><h2 className="section-title">素材从哪里来？</h2><p className="mt-1 text-xs text-ink-4">选择一种方式，之后仍可重新导入。</p></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <button type="button" className="source-choice" onClick={() => choose('upload')}>
                <UploadSimple size={24} className="text-accent" /><strong>上传本地视频</strong><span>适合已经下载好的原片，上传完成后直接进入素材库。</span>
              </button>
              <button type="button" className="source-choice" onClick={() => choose('link')}>
                <DownloadSimple size={24} className="text-accent" /><strong>从链接导入</strong><span>视频进入视频素材库，抖音图文原图进入图片素材库。</span>
              </button>
            </div>
          </div>
        )}

        {step === 1 && source === 'upload' && (
          <div><div className="mb-5"><h2 className="section-title">上传本地视频</h2><p className="mt-1 text-xs text-ink-4">上传期间请保持页面打开。</p></div><Dropzone accept="video/*" uploading={uploading} progress={progress} tip="支持常见视频格式，上传后自动生成封面" onFile={(file) => void onFile(file)} /></div>
        )}

        {step === 1 && source === 'link' && (
          <div>
            <label className="field-label">每行一个视频或图文链接<TextArea value={text} onChange={setText} rows={9} placeholder={'https://…\nhttps://…'} /></label>
            <div className="mt-4 flex flex-wrap justify-end gap-2"><Link to="/download"><Button variant="ghost">先解析画质</Button></Link><Button variant="primary" icon={<DownloadSimple size={15} />} loading={submitting} onClick={() => void submitLinks()}>提交下载</Button></div>
          </div>
        )}

        {step === 2 && (
          <div className="py-5 text-center">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success">✓</span>
            <h2 className="mt-4 text-lg font-medium text-ink-1">{uploaded ? '素材已入库' : '下载已进入队列'}</h2>
            <p className="mx-auto mt-2 max-w-lg text-[13px] leading-6 text-ink-3">{uploaded ? `「${uploaded.title}」可以直接剪辑。` : `已排队 ${taskCount} 个下载。可以离开本页，在任务中心查看进度和失败原因。`}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {uploaded ? <Link to="/edit" state={{ videoIds: [uploaded.id] }}><Button variant="primary">去智能剪辑</Button></Link> : <Link to="/tasks"><Button variant="primary">查看任务</Button></Link>}
              <Link to="/videos"><Button variant="ghost">打开素材库</Button></Link>
              <Button variant="text" onClick={reset}>再导入一条</Button>
            </div>
          </div>
        )}
      </Panel>

      {step === 1 && <Button className="mt-4" variant="text" icon={<ArrowLeft size={14} />} onClick={reset}>重新选择来源</Button>}
    </div>
  )
}
