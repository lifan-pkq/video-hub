import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DownloadSimple, UploadSimple } from '@phosphor-icons/react'
import { createBatchDownload, errorDetail, uploadVideo, type Video } from '../api'
import { Button, Dropzone, ProblemAlert, TextArea, toast } from '../ui'
import { WorkbenchLayout } from '../components/WorkbenchLayout'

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
    <WorkbenchLayout
      title="导入素材"
      subtitle="本地原片直接入库；分享链接交给下载队列。这里不保存别人的灵感笔记。"
      back={[{ to: '/videos', label: '返回素材库' }]}
      listLabel="步骤"
      listCount={`${step + 1}/3`}
      banner={problem ? <ProblemAlert message={problem.message} action={problem.action} /> : null}
      list={(
        <div role="listbox" aria-label="导入步骤">
          {steps.map((item) => (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={step === item.id}
              className={`stage-clip ${step === item.id ? 'is-on' : ''}`}
              disabled={item.id > step}
              onClick={() => { if (item.id < step) reset() }}
            >
              <span className="stage-clip-text">
                <strong>{item.label}</strong>
                <em>{item.id < step ? '已完成' : item.desc}</em>
              </span>
            </button>
          ))}
        </div>
      )}
      canvas={(
        <div className="stage-stack">
          {step === 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              <button type="button" className="vh-card p-5 text-left hover:border-accent" onClick={() => choose('upload')}>
                <UploadSimple size={22} className="text-accent" />
                <strong className="mt-3 block text-[15px] text-ink-1">上传本地视频</strong>
                <p className="mt-1 text-[12px] leading-5 text-ink-3">适合已经下载好的原片。上传完成后立刻出现在素材库。</p>
              </button>
              <button type="button" className="vh-card p-5 text-left hover:border-accent" onClick={() => choose('link')}>
                <DownloadSimple size={22} className="text-accent" />
                <strong className="mt-3 block text-[15px] text-ink-1">从链接导入</strong>
                <p className="mt-1 text-[12px] leading-5 text-ink-3">每行一条链接即可下载。视频进视频素材库；抖音图文会把原图存进图片素材库，无需 Cookie。</p>
              </button>
            </div>
          )}
          {step === 1 && source === 'upload' && (
            <Dropzone accept="video/*" uploading={uploading} progress={progress} tip="支持常见视频格式，上传后自动生成封面" onFile={(file) => void onFile(file)} />
          )}
          {step === 1 && source === 'link' && (
            <div className="stage-stack">
              <TextArea value={text} onChange={setText} rows={8} placeholder="每行一个视频或图文链接" />
              <div className="flex gap-2">
                <Button variant="primary" icon={<DownloadSimple size={15} />} loading={submitting} onClick={() => void submitLinks()}>提交下载</Button>
                <Link to="/download"><Button variant="ghost">去下载页解析画质</Button></Link>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="stage-stack">
              {uploaded ? (
                <p className="text-[13px] text-ink-2">「{uploaded.title}」已进入视频素材库，可以直接剪辑。</p>
              ) : (
                <p className="text-[13px] text-ink-2">已排队 {taskCount} 个下载。视频会进视频素材库，图文原图会进图片素材库。可以离开本页，失败原因会写在任务上。</p>
              )}
            </div>
          )}
        </div>
      )}
      side={(
        <div className="stage-stack">
          <p className="studio-fine">{steps[step]?.desc}。点左侧已完成的步骤可以重来。</p>
          {step > 0 && <Button variant="ghost" onClick={reset}>重选来源</Button>}
          {step === 2 && (
            <div className="studio-actions">
              {uploaded && <Link to="/edit" state={{ videoIds: [uploaded.id] }}><Button variant="primary">去智能剪辑</Button></Link>}
              {!uploaded && <Link to="/tasks"><Button variant="primary">查看任务</Button></Link>}
              <div className="studio-action-row">
                <Link to="/videos"><Button variant="ghost">打开素材库</Button></Link>
                <Button variant="ghost" onClick={reset}>再导入一条</Button>
              </div>
            </div>
          )}
        </div>
      )}
    />
  )
}
