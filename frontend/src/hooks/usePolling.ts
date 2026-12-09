import { useEffect, useRef } from 'react'

export interface PollingOptions {
  enabled?: boolean
  pauseWhenHidden?: boolean
}

/**
 * 串行轮询 Hook：上一轮异步请求完成后再排下一轮 setTimeout，
 * 避免 setInterval 重叠请求，并在页面隐藏时暂停轮询、切回前台立即恢复。
 */
export function usePolling(
  callback: () => void | Promise<void>,
  intervalMs: number,
  options: PollingOptions = {},
): void {
  const { enabled = true, pauseWhenHidden = true } = options
  const callbackRef = useRef(callback)
  callbackRef.current = callback

  useEffect(() => {
    if (!enabled || intervalMs <= 0) return
    let dead = false
    let timer: number | null = null
    let running = false

    const clear = () => {
      if (timer !== null) {
        window.clearTimeout(timer)
        timer = null
      }
    }

    const schedule = () => {
      if (dead || (pauseWhenHidden && document.hidden)) return
      clear()
      timer = window.setTimeout(() => {
        void run()
      }, intervalMs)
    }

    const run = async () => {
      if (dead || running || (pauseWhenHidden && document.hidden)) return
      running = true
      try {
        await callbackRef.current()
      } finally {
        running = false
        schedule()
      }
    }

    const onVisibilityChange = () => {
      if (!pauseWhenHidden) return
      if (document.hidden) {
        clear()
      } else {
        void run()
      }
    }

    schedule()
    if (pauseWhenHidden) {
      document.addEventListener('visibilitychange', onVisibilityChange)
    }

    return () => {
      dead = true
      clear()
      if (pauseWhenHidden) {
        document.removeEventListener('visibilitychange', onVisibilityChange)
      }
    }
  }, [enabled, intervalMs, pauseWhenHidden])
}
