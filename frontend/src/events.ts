import { useEffect, useRef } from 'react'
import { fetchTasks, getWsUrl, type TaskSummary } from './api'

/** 实时事件（WS 推送或轮询降级合成） */
export type EventMsg =
  | { type: 'snapshot'; tasks: TaskSummary[] }
  | { type: 'task_updated'; task: TaskSummary }
  | { type: 'ping' }

/** 连续 WS 连接失败多少次后降级为轮询 */
const MAX_WS_FAILURES = 3
/** 降级后轮询间隔 */
const POLL_INTERVAL = 15000
/** 降级模式下尝试恢复 WS 的间隔 */
const WS_RECOVER_INTERVAL = 60000
/** 重连退避：1s 起步指数翻倍，30s 封顶 */
const backoff = (attempt: number) => Math.min(30000, 1000 * 2 ** attempt)

function isEventMsg(v: unknown): v is EventMsg {
  if (typeof v !== 'object' || v === null) return false
  const t = (v as { type?: unknown }).type
  return t === 'snapshot' || t === 'task_updated' || t === 'ping'
}

function sameTask(a: TaskSummary, b: TaskSummary): boolean {
  return (
    a.status === b.status &&
    a.progress === b.progress &&
    a.title === b.title &&
    a.finished_at === b.finished_at
  )
}

type Listener = (msg: EventMsg) => void

const listeners = new Set<Listener>()
let sharedWs: WebSocket | null = null
let sharedRetryTimer: number | null = null
let sharedPollTimer: number | null = null
let sharedRecoverTimer: number | null = null
let sharedFailures = 0
let sharedAttempt = 0
let hasSnapshot = false
let prevTasks = new Map<string, TaskSummary>()

function emitAll(msg: EventMsg): void {
  listeners.forEach((fn) => fn(msg))
}

function stopPolling(): void {
  if (sharedPollTimer !== null) {
    window.clearInterval(sharedPollTimer)
    sharedPollTimer = null
  }
  if (sharedRecoverTimer !== null) {
    window.clearInterval(sharedRecoverTimer)
    sharedRecoverTimer = null
  }
}

async function pollOnce(): Promise<void> {
  if (listeners.size === 0 || document.hidden) return
  try {
    const tasks = await fetchTasks()
    if (listeners.size === 0) return
    const isFirst = !hasSnapshot
    const next = new Map<string, TaskSummary>()
    for (const t of tasks) {
      next.set(t.id, t)
      const prev = prevTasks.get(t.id)
      if (!isFirst && (!prev || !sameTask(prev, t))) emitAll({ type: 'task_updated', task: t })
    }
    if (isFirst) {
      hasSnapshot = true
      emitAll({ type: 'snapshot', tasks })
    }
    prevTasks = next
  } catch {
    // 静默，下一轮重试
  }
}

function startPolling(): void {
  if (sharedPollTimer !== null || listeners.size === 0) return
  hasSnapshot = false
  prevTasks = new Map()
  sharedPollTimer = window.setInterval(() => {
    void pollOnce()
  }, POLL_INTERVAL)
  sharedRecoverTimer = window.setInterval(() => {
    if (listeners.size > 0 && !sharedWs && !document.hidden) {
      sharedFailures = 0
      sharedAttempt = 0
      connectShared(true)
    }
  }, WS_RECOVER_INTERVAL)
  void pollOnce()
}

function scheduleRetry(): void {
  if (listeners.size === 0 || sharedRetryTimer !== null) return
  sharedRetryTimer = window.setTimeout(() => {
    sharedRetryTimer = null
    connectShared(false)
  }, backoff(sharedAttempt))
  sharedAttempt += 1
}

function onWsFailure(): void {
  sharedFailures += 1
  if (sharedFailures >= MAX_WS_FAILURES) {
    startPolling()
  } else {
    scheduleRetry()
  }
}

function connectShared(isRecovery: boolean): void {
  if (listeners.size === 0) return
  if (!isRecovery && sharedPollTimer !== null) return
  if (sharedWs) return
  let ws: WebSocket
  try {
    ws = new WebSocket(getWsUrl())
  } catch {
    if (!isRecovery) onWsFailure()
    return
  }
  sharedWs = ws
  ws.onopen = () => {
    sharedFailures = 0
    sharedAttempt = 0
    stopPolling()
  }
  ws.onmessage = (e: MessageEvent<string>) => {
    try {
      const msg: unknown = JSON.parse(e.data)
      if (isEventMsg(msg)) emitAll(msg)
    } catch {
      // 忽略无法解析的帧
    }
  }
  ws.onerror = () => {
    ws.close()
  }
  ws.onclose = () => {
    if (sharedWs === ws) sharedWs = null
    if (listeners.size === 0) return
    if (!isRecovery) onWsFailure()
  }
}

function teardownShared(): void {
  stopPolling()
  if (sharedRetryTimer !== null) {
    window.clearTimeout(sharedRetryTimer)
    sharedRetryTimer = null
  }
  if (sharedWs) {
    sharedWs.onclose = null
    sharedWs.close()
    sharedWs = null
  }
  sharedFailures = 0
  sharedAttempt = 0
  hasSnapshot = false
  prevTasks = new Map()
}

/**
 * 订阅全局实时事件（多组件共享同一条 WebSocket 连接）：
 * 优先 WebSocket（/api/ws），连续 3 次连接失败后自动降级为 15s 轮询，
 * 并在降级期间每 60s 尝试自动恢复 WebSocket。组件全部卸载后自动断开清理。
 */
export function useEvents(handler: (msg: EventMsg) => void): void {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  useEffect(() => {
    const listener: Listener = (msg) => handlerRef.current(msg)
    const wasEmpty = listeners.size === 0
    listeners.add(listener)
    if (wasEmpty) {
      connectShared(false)
    }
    return () => {
      listeners.delete(listener)
      if (listeners.size === 0) {
        teardownShared()
      }
    }
  }, [])
}
