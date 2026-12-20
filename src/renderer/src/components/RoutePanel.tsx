import type { LlmRoleName } from '@shared/types'
import { useEffect, useState } from 'react'
import { useAppStore } from '../stores/appStore'
import { Badge, Button, cn, INPUT_CLASS } from './ui'

const ROLES: Array<{ key: LlmRoleName; label: string; hint: string }> = [
  { key: 'architect', label: '架构师', hint: '设定 / 大纲 / 细纲' },
  { key: 'writer', label: '写作', hint: '正文 / 续写 / 重写 / 润色' },
  { key: 'extractor', label: '提取', hint: '摘要 / 状态抽取' }
]

function RouteRow({ role, label, hint }: { role: LlmRoleName; label: string; hint: string }) {
  const providers = useAppStore((s) => s.providers)
  const routes = useAppStore((s) => s.routes)
  const loading = useAppStore((s) => s.loading)
  const saveRoute = useAppStore((s) => s.saveRoute)
  const removeRoute = useAppStore((s) => s.removeRoute)

  const route = routes.find((item) => item.role === role) ?? null
  const enabledProviders = providers.filter((item) => item.enabled)
  const fallbackCandidates = enabledProviders.filter((item) => item.id !== (route?.providerId ?? -1))

  const [providerId, setProviderId] = useState(route?.providerId ?? enabledProviders[0]?.id ?? 0)
  const [model, setModel] = useState(route?.model ?? '')
  const [maxConcurrency, setMaxConcurrency] = useState(route?.maxConcurrency ?? 2)
  const [fallback, setFallback] = useState<number[]>(route?.fallbackChain ?? [])

  useEffect(() => {
    setProviderId(route?.providerId ?? enabledProviders[0]?.id ?? 0)
    setModel(route?.model ?? '')
    setMaxConcurrency(route?.maxConcurrency ?? 2)
    setFallback(route?.fallbackChain ?? [])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.id, route?.updatedAt, providers.length])

  const toggleFallback = (id: number): void => {
    setFallback((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id].slice(0, 5)))
  }

  return (
    <div className="border-t border-ink-border pt-4 first:border-t-0 first:pt-0">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[140px_1fr_1fr] md:items-center">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-ink-text">{label}</span>
            <Badge tone={route ? 'primary' : 'neutral'}>{route ? '已配置' : '默认端点'}</Badge>
          </div>
          <div className="mt-0.5 text-[11px] text-ink-subtle">{hint}</div>
        </div>
        <select
          value={providerId}
          onChange={(event) => setProviderId(Number(event.target.value))}
          className={INPUT_CLASS}
          aria-label={`${label} 使用的端点`}
        >
          {enabledProviders.length === 0 && <option value={0}>（没有启用的端点）</option>}
          {enabledProviders.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · {item.model}
            </option>
          ))}
        </select>
        <input
          value={model}
          onChange={(event) => setModel(event.target.value)}
          placeholder="留空 = 端点默认模型"
          aria-label={`${label} 使用的模型`}
          className={`${INPUT_CLASS} font-mono`}
        />
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1.5 text-ink-muted">
          并发
          <input
            type="number"
            min={1}
            max={8}
            value={maxConcurrency}
            onChange={(event) => setMaxConcurrency(Number(event.target.value) || 1)}
            className="h-7 w-16 rounded-control border border-ink-border bg-ink-surface px-2 text-xs text-ink-text outline-none focus:border-ink-primary focus:ring-2 focus:ring-ink-primary/15"
          />
        </label>

        {fallbackCandidates.length > 0 && (
          <span className="flex flex-wrap items-center gap-1.5 text-ink-subtle">
            失败回退：
            {fallbackCandidates.map((item) => (
              <label
                key={item.id}
                className={cn(
                  'transition-ink flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5',
                  fallback.includes(item.id)
                    ? 'border-ink-primary-border bg-ink-primary-soft text-ink-primary'
                    : 'border-ink-border text-ink-muted hover:border-ink-border-strong'
                )}
              >
                <input
                  type="checkbox"
                  checked={fallback.includes(item.id)}
                  onChange={() => toggleFallback(item.id)}
                  className="h-3 w-3 accent-ink-primary"
                />
                {item.name}
              </label>
            ))}
          </span>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          {route && (
            <Button size="sm" variant="ghost" disabled={loading} onClick={() => void removeRoute(role)}>
              恢复默认
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={loading || providerId === 0}
            onClick={() => void saveRoute({ role, providerId, model, fallbackChain: fallback, maxConcurrency })}
          >
            保存
          </Button>
        </div>
      </div>
    </div>
  )
}

/** M18 模型页 · 角色与模型（仅保留写作闭环需要的 架构师 / 写作 / 提取 三角色） */
export default function RoutePanel() {
  const loadRoutes = useAppStore((s) => s.loadRoutes)

  useEffect(() => {
    void loadRoutes()
  }, [loadRoutes])

  return (
    <section className="rounded-card border border-ink-border bg-ink-surface p-5 shadow-card">
      <h2 className="text-sm font-semibold text-ink-text">角色与模型</h2>
      <p className="mt-1 text-xs leading-5 text-ink-muted">
        不同环节可指向不同端点和模型；未单独配置时自动使用第一个启用的端点（例如架构用强模型、写作用性价比模型）。
      </p>
      <div className="mt-4 flex flex-col gap-4">
        {ROLES.map((item) => (
          <RouteRow key={item.key} role={item.key} label={item.label} hint={item.hint} />
        ))}
      </div>
    </section>
  )
}
