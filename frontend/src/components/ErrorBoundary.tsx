import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from '../ui'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

/** 捕获页面渲染异常与发版后的动态模块加载失败，避免整页白屏。 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('页面渲染异常:', error, info.componentStack)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleReset = () => {
    this.setState({ error: null })
  }

  render() {
    if (!this.state.error) return this.props.children
    const message = this.state.error.message || '页面加载失败'
    return (
      <div className="mx-auto my-12 max-w-lg rounded-2xl border border-line bg-card p-6 text-center shadow-card">
        <h2 className="text-base font-semibold text-ink-1">页面加载遇到问题</h2>
        <p className="mt-2 break-words text-[13px] text-ink-3">
          {message}
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <Button variant="ghost" onClick={this.handleReset}>重试渲染</Button>
          <Button variant="primary" onClick={this.handleReload}>刷新页面</Button>
        </div>
      </div>
    )
  }
}
