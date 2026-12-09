import type { ReactNode } from 'react'

export interface TabOption<T extends string = string> {
  value: T
  label: ReactNode
  badge?: ReactNode
  icon?: ReactNode
}

interface Props<T extends string = string> {
  value: T
  onChange: (value: T) => void
  options: TabOption<T>[]
  variant?: 'pill' | 'underline'
  size?: 'sm' | 'md'
  className?: string
  full?: boolean
}

/** 统一标签切换组件：支持胶囊分段与下划线两种风格 */
export default function Tabs<T extends string = string>({
  value,
  onChange,
  options,
  variant = 'pill',
  size = 'md',
  className = '',
  full = false,
}: Props<T>) {
  if (variant === 'underline') {
    return (
      <div
        role="tablist"
        className={`flex items-center gap-1 border-b border-line-soft ${className}`}
      >
        {options.map((opt) => {
          const active = opt.value === value
          return (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(opt.value)}
              className={`relative inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 font-medium transition-colors ${
                full ? 'flex-1' : ''
              } ${size === 'sm' ? 'h-9 text-xs' : 'h-10 text-[13px]'} ${
                active ? 'text-ink-1' : 'text-ink-3 hover:text-ink-1'
              }`}
            >
              {opt.icon}
              <span>{opt.label}</span>
              {opt.badge != null && (
                <span className={`tnum rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                  active ? 'bg-accent-soft text-accent' : 'bg-fill-deep text-ink-3'
                }`}>
                  {opt.badge}
                </span>
              )}
              {active && (
                <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-accent" />
              )}
            </button>
          )
        })}
      </div>
    )
  }

  return (
    <div
      role="tablist"
      className={`inline-flex items-center gap-1 rounded-xl border border-line-soft bg-fill p-1 ${
        full ? 'flex w-full' : ''
      } ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-all ${
              full ? 'flex-1' : ''
            } ${size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]'} ${
              active
                ? 'bg-elevated text-ink-1 shadow-card ring-1 ring-line'
                : 'text-ink-3 hover:text-ink-1'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
            {opt.badge != null && (
              <span className={`tnum rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                active ? 'bg-accent-soft text-accent' : 'bg-fill-deep text-ink-3'
              }`}>
                {opt.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
