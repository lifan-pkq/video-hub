/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // 新版语义 Token（Pro Creator Studio 2.0）
        canvas: 'var(--bg-canvas)',
        surface: 'var(--bg-surface)',
        elevated: 'var(--bg-elevated)',
        // 兼容别名
        base: 'var(--bg-canvas)',
        card: 'var(--bg-surface)',
        raise: 'var(--bg-elevated)',
        line: 'var(--border-default)',
        'line-soft': 'var(--border-subtle)',
        'line-strong': 'var(--border-strong)',
        fill: 'var(--bg-subtle)',
        'fill-deep': 'var(--bg-hover)',
        ink: {
          1: 'var(--text-primary)',
          2: 'var(--text-secondary)',
          3: 'var(--text-muted)',
          4: 'var(--text-faint)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          hover: 'var(--accent-hover)',
          active: 'var(--accent-active)',
          soft: 'var(--accent-soft)',
        },
        danger: { DEFAULT: 'var(--danger)', soft: 'var(--danger-soft)' },
        success: { DEFAULT: 'var(--success)', soft: 'var(--success-soft)' },
        warning: { DEFAULT: 'var(--warning)', soft: 'var(--warning-soft)' },
        info: { DEFAULT: 'var(--info)', soft: 'var(--info-soft)' },
      },
      fontFamily: {
        sans: ['"Noto Sans SC Variable"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Outfit', '"Noto Sans SC Variable"', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        pop: 'var(--shadow-pop)',
        glow: '0 0 0 1px var(--accent-ring), 0 8px 24px -8px var(--accent-soft)',
      },
    },
  },
  plugins: [],
}
