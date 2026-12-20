import { useEffect, useState } from 'react'
import ProviderPanel from '../components/ProviderPanel'
import RoutePanel from '../components/RoutePanel'
import UsagePanel from '../components/UsagePanel'
import ThemeToggle from '../components/ThemeToggle'
import { IconBack } from '../components/workspace/icons'
import { Badge, Button, cn } from '../components/ui'
import { useAppStore } from '../stores/appStore'

const SECTIONS = [
  { id: 'official', label: '官方 API' },
  { id: 'proxy', label: '自定义反代' },
  { id: 'route', label: '角色与模型' },
  { id: 'usage', label: '用量' }
] as const

type SectionId = (typeof SECTIONS)[number]['id']

/**
 * M18 模型页（顶栏「模型」入口 · 一页式）：
 * 官方 API / 自定义反代 / 角色与模型 / 用量 四段，左侧锚点导航直达。
 */
export default function Model() {
  const activeProjectId = useAppStore((s) => s.activeProjectId)
  const setView = useAppStore((s) => s.setView)
  const providers = useAppStore((s) => s.providers)
  const loadProviders = useAppStore((s) => s.loadProviders)
  const loadUsage = useAppStore((s) => s.loadUsage)

  const [active, setActive] = useState<SectionId>('official')

  useEffect(() => {
    void loadProviders()
    void loadUsage()
  }, [loadProviders, loadUsage])

  const hasEnabled = providers.some((item) => item.enabled)
  const goBack = (): void => setView(activeProjectId !== null ? 'workspace' : 'bookshelf')

  const jump = (id: SectionId): void => {
    setActive(id)
    document.getElementById(`model-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-bg text-ink-text">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-ink-border bg-ink-surface px-3">
        <Button size="sm" variant="ghost" className="-ml-1" onClick={goBack}>
          <IconBack className="h-4 w-4" />
          返回
        </Button>
        <span className="text-sm font-semibold text-ink-text">模型接入</span>
        <div className="ml-auto flex items-center gap-2">
          {hasEnabled ? <Badge tone="success">默认端点可用</Badge> : <Badge tone="warning">尚未配置模型</Badge>}
          <ThemeToggle />
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav
          className="hidden w-[190px] shrink-0 flex-col gap-0.5 border-r border-ink-border bg-ink-surface px-3 py-5 md:flex"
          aria-label="模型页导航"
        >
          {SECTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => jump(item.id)}
              aria-current={active === item.id ? 'true' : undefined}
              className={cn(
                'transition-ink rounded-control px-2.5 py-2 text-left text-[13px] focus-visible:ring-2 focus-visible:ring-ink-primary/40 focus-visible:outline-none',
                active === item.id
                  ? 'bg-ink-primary-soft font-medium text-ink-primary'
                  : 'text-ink-muted hover:bg-ink-surface-2 hover:text-ink-text'
              )}
            >
              {item.label}
            </button>
          ))}
          <div className="mt-auto px-2 pb-1 text-[11px] leading-5 text-ink-subtle">
            密钥经系统级加密后仅保存在本机；正文只发送到你配置的端点。
          </div>
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-[900px] flex-col gap-4 px-5 py-6 md:px-8">
            <div id="model-official" className="scroll-mt-4">
              <ProviderPanel kind="openai-compatible" />
            </div>
            <div id="model-proxy" className="scroll-mt-4">
              <ProviderPanel kind="custom-reverse-proxy" />
            </div>
            <div id="model-route" className="scroll-mt-4">
              <RoutePanel />
            </div>
            <div id="model-usage" className="scroll-mt-4">
              <UsagePanel />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
