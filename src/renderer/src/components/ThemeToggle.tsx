import { useAppStore } from '../stores/appStore'
import { IconSunMoon } from './workspace/icons'

/** 深浅主题切换：选择写入 localStorage，下次启动沿用 */
export default function ThemeToggle() {
  const theme = useAppStore((s) => s.theme)
  const toggleTheme = useAppStore((s) => s.toggleTheme)
  const dark = theme === 'dark'
  const label = dark ? '切换到浅色主题' : '切换到深色主题'

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      className="transition-ink inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-ink-surface-2 hover:text-ink-text focus-visible:ring-2 focus-visible:ring-ink-primary/45 focus-visible:outline-none"
    >
      <IconSunMoon dark={dark} />
    </button>
  )
}
