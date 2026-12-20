import { useEffect } from 'react'
import { useAppStore } from '../stores/appStore'

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString('zh-CN', { hour12: false })
}

function StatTile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-card border border-ink-border bg-ink-surface-2 px-3.5 py-3">
      <p className="text-[11px] text-ink-muted">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight text-ink-text tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-ink-subtle">{hint}</p>}
    </div>
  )
}

/** M18 模型页 · 用量（本地调用记账，不联网上报） */
export default function UsagePanel() {
  const usage = useAppStore((s) => s.usage)
  const loadUsage = useAppStore((s) => s.loadUsage)

  useEffect(() => {
    void loadUsage()
  }, [loadUsage])

  if (!usage) {
    return (
      <section className="rounded-card border border-ink-border bg-ink-surface p-5 text-sm text-ink-subtle shadow-card">
        加载用量数据…
      </section>
    )
  }

  const totalTokens = usage.promptTokens + usage.completionTokens
  const avgMs = usage.totalCalls > 0 ? Math.round(usage.totalDurationMs / usage.totalCalls) : 0

  return (
    <section className="rounded-card border border-ink-border bg-ink-surface p-5 shadow-card">
      <h2 className="text-sm font-semibold text-ink-text">用量</h2>
      <p className="mt-1 text-xs leading-5 text-ink-muted">仅记录本机调用记账；不联网上报。</p>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label="总调用次数"
          value={usage.totalCalls}
          hint={usage.failedCalls > 0 ? `失败 ${usage.failedCalls} 次` : '无失败'}
        />
        <StatTile
          label="总 Token"
          value={totalTokens.toLocaleString()}
          hint={`输入 ${usage.promptTokens.toLocaleString()} / 输出 ${usage.completionTokens.toLocaleString()}`}
        />
        <StatTile
          label="平均耗时"
          value={`${avgMs} ms`}
          hint={usage.totalCalls > 0 ? `合计 ${(usage.totalDurationMs / 1000).toFixed(1)} s` : '—'}
        />
        <StatTile label="活跃角色" value={usage.byRole.length} hint="已产生调用的角色数" />
      </div>

      <div className="mt-5">
        <h3 className="text-xs font-semibold text-ink-muted">按角色</h3>
        {usage.byRole.length === 0 ? (
          <p className="mt-2 text-xs text-ink-subtle">还没有调用记录</p>
        ) : (
          <div className="mt-2 flex flex-col gap-1.5">
            {usage.byRole.map((row) => (
              <div key={row.role} className="flex items-center gap-3 text-xs text-ink-muted">
                <span className="w-20 shrink-0 font-medium text-ink-text">{row.role}</span>
                <span className="w-16 shrink-0 tabular-nums">{row.calls} 次</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-surface-3">
                  <div
                    className="h-full rounded-full bg-ink-primary"
                    style={{ width: `${Math.min(100, Math.round((row.tokens / Math.max(1, totalTokens)) * 100))}%` }}
                  />
                </div>
                <span className="w-24 shrink-0 text-right tabular-nums text-ink-subtle">
                  {row.tokens.toLocaleString()} token
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-5 border-t border-ink-border pt-4">
        <h3 className="text-xs font-semibold text-ink-muted">最近调用</h3>
        {usage.recent.length === 0 ? (
          <p className="mt-2 text-xs text-ink-subtle">还没有调用记录</p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs text-ink-muted">
              <thead>
                <tr className="text-ink-subtle">
                  <th className="py-1.5 pr-3 font-normal">时间</th>
                  <th className="py-1.5 pr-3 font-normal">角色</th>
                  <th className="py-1.5 pr-3 font-normal">端点</th>
                  <th className="py-1.5 pr-3 font-normal">模型</th>
                  <th className="py-1.5 pr-3 text-right font-normal">Token</th>
                  <th className="py-1.5 pr-3 text-right font-normal">耗时</th>
                  <th className="py-1.5 font-normal">状态</th>
                </tr>
              </thead>
              <tbody>
                {usage.recent.map((row) => (
                  <tr key={row.id} className="border-t border-ink-border">
                    <td className="py-1.5 pr-3 whitespace-nowrap text-ink-subtle">{formatTime(row.createdAt)}</td>
                    <td className="py-1.5 pr-3">{row.role}</td>
                    <td className="py-1.5 pr-3">{row.providerName}</td>
                    <td className="max-w-[160px] truncate py-1.5 pr-3 font-mono" title={row.model}>
                      {row.model}
                    </td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{row.promptTokens + row.completionTokens}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums">{row.durationMs} ms</td>
                    <td className={`py-1.5 ${row.success ? 'text-ink-success' : 'text-ink-danger'}`}>
                      {row.success ? '成功' : `失败：${row.error.slice(0, 40)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}
