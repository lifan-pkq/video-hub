import type { ReactNode } from 'react'
import { Check } from '@phosphor-icons/react'

export interface ChoiceOption<T extends string = string> {
  value: T
  title: string
  detail?: string
  icon?: ReactNode
}

interface Props<T extends string = string> {
  value: T
  onChange: (value: T) => void
  options: ChoiceOption<T>[]
  columns?: 2 | 3 | 4
  ariaLabel?: string
  className?: string
}

const COLS: Record<2 | 3 | 4, string> = {
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-3',
  4: 'grid-cols-2',
}

/** 统一单选卡片组：用于画幅版式、字幕策略、画风选择等 */
export default function ChoiceCard<T extends string = string>({
  value,
  onChange,
  options,
  columns = 2,
  ariaLabel,
  className = '',
}: Props<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`grid gap-2 ${COLS[columns]} ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`group relative flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
              active
                ? 'border-accent bg-accent-soft/60 shadow-glow'
                : 'border-line-soft bg-fill hover:border-line hover:bg-fill-deep'
            }`}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className={`flex items-center gap-1.5 text-[13px] font-medium ${
                active ? 'text-accent' : 'text-ink-1'
              }`}>
                {opt.icon}
                {opt.title}
              </span>
              {active && (
                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-accent text-white">
                  <Check size={10} weight="bold" />
                </span>
              )}
            </div>
            {opt.detail && (
              <span className="mt-1 text-[11px] leading-relaxed text-ink-3">
                {opt.detail}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
