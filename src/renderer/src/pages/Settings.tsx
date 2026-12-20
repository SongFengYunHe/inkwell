import ThemeToggle from '../components/ThemeToggle'
import { IconBack, IconSunMoon } from '../components/workspace/icons'
import { Button, cn } from '../components/ui'
import { useAppStore, type Theme } from '../stores/appStore'

/** 隐私与后台行为四条（M8 §5.4） */
const PRIVACY_POINTS: Array<{ title: string; detail: string }> = [
  { title: '不联网', detail: '除你显式配置的模型端点外，应用不向任何服务器发送数据；没有遥测、没有上报。' },
  { title: '不自启', detail: '不写入开机自启项（不调用系统登录项设置），关闭即彻底退出。' },
  { title: '不驻留', detail: '不创建托盘图标、不常驻后台；退出后任务管理器无 Inkwell 残留进程。' },
  { title: '无遥测', detail: '不采集设备信息、使用统计或崩溃日志上传；用量页仅记录本地调用记账。' }
]

const THEME_OPTIONS: Array<{ value: Theme; label: string; hint: string }> = [
  { value: 'light', label: '浅色', hint: '默认 · 清爽明亮' },
  { value: 'dark', label: '深色', hint: '夜间护眼' }
]

/**
 * M18 设置页（精简为两项）：
 *   外观（浅色 / 深色） + 关于（版本号、隐私与后台行为声明）。
 * 模型接入已独立为「模型」页（顶栏入口）。
 */
export default function Settings() {
  const activeProjectId = useAppStore((s) => s.activeProjectId)
  const setView = useAppStore((s) => s.setView)
  const theme = useAppStore((s) => s.theme)
  const setTheme = useAppStore((s) => s.setTheme)

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-bg text-ink-text">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-ink-border bg-ink-surface px-3">
        <Button
          size="sm"
          variant="ghost"
          className="-ml-1"
          onClick={() => setView(activeProjectId === null ? 'bookshelf' : 'workspace')}
        >
          <IconBack className="h-4 w-4" />
          返回
        </Button>
        <span className="text-sm font-semibold text-ink-text">设置</span>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 px-6 py-8">
          {/* 外观 */}
          <section className="rounded-card border border-ink-border bg-ink-surface p-5 shadow-card">
            <h2 className="text-sm font-semibold text-ink-text">外观</h2>
            <p className="mt-1 text-xs leading-5 text-ink-muted">选择界面明暗主题；切换立即生效并保存在本机。</p>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {THEME_OPTIONS.map((option) => {
                const selected = theme === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setTheme(option.value)}
                    className={cn(
                      'transition-ink flex items-center gap-3 rounded-card border p-3.5 text-left focus-visible:ring-2 focus-visible:ring-ink-primary/40 focus-visible:outline-none',
                      selected
                        ? 'border-ink-primary bg-ink-primary-soft'
                        : 'border-ink-border bg-ink-surface hover:border-ink-border-strong hover:bg-ink-surface-2'
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-control border',
                        selected
                          ? 'border-ink-primary-border bg-ink-surface text-ink-primary'
                          : 'border-ink-border bg-ink-surface-2 text-ink-muted'
                      )}
                    >
                      <IconSunMoon dark={option.value === 'dark'} className="h-[18px] w-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium text-ink-text">{option.label}</span>
                      <span className="mt-0.5 block text-[11px] text-ink-muted">{option.hint}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          {/* 关于 */}
          <section className="rounded-card border border-ink-border bg-ink-surface p-5 shadow-card">
            <h2 className="text-sm font-semibold text-ink-text">关于</h2>
            <p className="mt-1 text-xs leading-5 text-ink-muted">版本信息与本地隐私说明。</p>
            <div className="mt-4 flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ink-primary text-sm font-bold text-ink-on-primary">
                I
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-ink-text">Inkwell</h2>
                <p className="text-xs text-ink-subtle">版本 1.1.0 · 本地优先的 AI 长篇小说写作工作台</p>
              </div>
            </div>

            <div className="mt-5 border-t border-ink-border pt-4">
              <h3 className="text-xs font-semibold text-ink-muted">隐私与后台行为</h3>
              <ul className="mt-3 flex flex-col gap-3">
                {PRIVACY_POINTS.map((point) => (
                  <li key={point.title} className="flex gap-3">
                    <span className="mt-0.5 h-fit shrink-0 rounded-md border border-ink-success-border bg-ink-success-soft px-2 py-0.5 text-[11px] font-medium text-ink-success">
                      {point.title}
                    </span>
                    <span className="text-xs leading-5 text-ink-muted">{point.detail}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
