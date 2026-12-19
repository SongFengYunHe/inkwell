import { useAppStore } from '../stores/appStore'
import { Spinner } from './ui'

/** 新建向导的进度 / 结果条：运行中显示进度与停止按钮，结束后显示一次性结果提示 */
export default function WizardBanner() {
  const wizard = useAppStore((s) => s.wizard)
  const wizardNotice = useAppStore((s) => s.wizardNotice)
  const abortWizard = useAppStore((s) => s.abortWizard)
  const clearWizardNotice = useAppStore((s) => s.clearWizardNotice)

  if (!wizard && !wizardNotice) return null

  if (wizard) {
    const progress = wizard.progress
    const percent = progress && progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0

    return (
      <div className="shrink-0 border-b border-ink-primary-border bg-ink-primary-soft px-4 py-2 text-xs text-ink-text">
        <div className="flex items-center gap-2.5">
          <Spinner className="text-ink-primary" />
          <span className="shrink-0 font-medium">AI 生成中</span>
          <span className="min-w-0 flex-1 truncate text-ink-muted">{progress?.message ?? '正在准备…'}</span>
          <button
            type="button"
            onClick={() => void abortWizard()}
            className="transition-ink shrink-0 rounded-control border border-ink-primary-border bg-ink-surface px-2.5 py-0.5 text-xs text-ink-text hover:bg-ink-surface-2"
          >
            停止
          </button>
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-primary-border/60">
          <div className="h-full rounded-full bg-ink-primary transition-all" style={{ width: `${percent}%` }} />
        </div>
      </div>
    )
  }

  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-ink-success-border bg-ink-success-soft px-4 py-2 text-xs text-ink-success">
      <span className="min-w-0 flex-1 truncate">{wizardNotice}</span>
      <button
        type="button"
        onClick={clearWizardNotice}
        className="shrink-0 rounded-control px-2 py-0.5 hover:bg-ink-surface/40"
      >
        关闭
      </button>
    </div>
  )
}
