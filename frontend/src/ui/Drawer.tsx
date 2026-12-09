import { useEffect, useId, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from '@phosphor-icons/react'

interface Props {
  open: boolean
  onClose: () => void
  title?: ReactNode
  subtitle?: ReactNode
  extra?: ReactNode
  footer?: ReactNode
  width?: number
  children: ReactNode
}

/** 右侧滑出抽屉：用于全局任务队列、素材检视器与高级参数面板 */
export default function Drawer({
  open,
  onClose,
  title,
  subtitle,
  extra,
  footer,
  width = 420,
  children,
}: Props) {
  const titleId = useId()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [open, onClose])

  if (!open) return null

  return createPortal(
    <div className="fixed inset-0 z-[100] flex justify-end">
      <div
        className="fade-in fixed inset-0 backdrop-blur-[2px]"
        style={{ backgroundColor: 'var(--mask)' }}
        onClick={onClose}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        style={{ maxWidth: width }}
        className="drawer-in relative z-10 flex h-full w-full flex-col border-l border-line bg-surface shadow-pop"
      >
        {(title || extra) && (
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line-soft px-5 py-3.5">
            <div className="min-w-0 flex-1">
              {title && (
                <h2 id={titleId} className="truncate text-[15px] font-semibold text-ink-1">
                  {title}
                </h2>
              )}
              {subtitle && <p className="mt-0.5 truncate text-xs text-ink-3">{subtitle}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {extra}
              <button
                type="button"
                aria-label="关闭"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 transition-colors hover:bg-fill-deep hover:text-ink-1"
              >
                <X size={16} />
              </button>
            </div>
          </header>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && (
          <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line-soft bg-surface px-5 py-3">
            {footer}
          </footer>
        )}
      </aside>
    </div>,
    document.body,
  )
}
