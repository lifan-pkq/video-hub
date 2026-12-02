import { useEffect, useState } from 'react'
import { CheckCircle, Info, Warning, X, XCircle } from '@phosphor-icons/react'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

interface ToastItem {
  id: number
  type: ToastType
  text: string
}

let push: ((t: ToastType, text: string) => void) | null = null
// 模块级自增 id，避免 StrictMode 双挂载重置导致 key 冲突
let toastSeq = 0

/** 全局轻提示：`toast.success('已保存')` */
export const toast = {
  success: (text: string) => push?.('success', text),
  error: (text: string) => push?.('error', text),
  warning: (text: string) => push?.('warning', text),
  info: (text: string) => push?.('info', text),
}

const META: Record<ToastType, { icon: typeof CheckCircle; cls: string }> = {
  success: { icon: CheckCircle, cls: 'text-success' },
  error: { icon: XCircle, cls: 'text-danger' },
  warning: { icon: Warning, cls: 'text-warning' },
  info: { icon: Info, cls: 'text-ink-3' },
}

/** 挂在 App 根部 */
export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([])

  useEffect(() => {
    const timers = new Set<number>()
    push = (type, text) => {
      const item = { id: ++toastSeq, type, text }
      setItems((prev) => [...prev.slice(-4), item])
      const timer = window.setTimeout(() => {
        timers.delete(timer)
        setItems((prev) => prev.filter((t) => t.id !== item.id))
      }, type === 'error' ? 8000 : 3500)
      timers.add(timer)
    }
    return () => {
      push = null
      timers.forEach((t) => window.clearTimeout(t))
      timers.clear()
    }
  }, [])

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed left-1/2 top-5 z-[200] flex -translate-x-1/2 flex-col items-center gap-2"
    >
      {items.map((t) => {
        const Icon = META[t.type].icon
        return (
          <div
            key={t.id}
            className="toast-in pointer-events-auto flex max-w-[80vw] items-center gap-2 rounded-[10px] border border-line bg-raise px-4 py-2.5 text-[13px] text-ink-1 shadow-pop"
          >
            <Icon size={16} weight="fill" className={META[t.type].cls} />
            <span className="break-all">{t.text}</span>
            <button
              type="button"
              aria-label="关闭提示"
              className="ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-4 hover:bg-fill hover:text-ink-1"
              onClick={() => setItems((prev) => prev.filter((item) => item.id !== t.id))}
            >
              <X size={13} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
