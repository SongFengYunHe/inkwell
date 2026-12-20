import type { ProviderKind, ProviderTestResult } from '@shared/types'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useAppStore } from '../stores/appStore'
import { Badge, Button, cn, INPUT_CLASS, Labeled } from './ui'

interface ProviderForm {
  id?: number
  name: string
  baseUrl: string
  model: string
  apiKey: string
  enabled: boolean
  headersText: string
  rateLimitPerMin: number
  riskAccepted: boolean
}

const PRESETS = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'Kimi / Moonshot', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { label: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-plus' },
  { label: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash' },
  { label: 'Ollama 本地', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:7b' }
]

function defaultForm(kind: ProviderKind): ProviderForm {
  if (kind === 'custom-reverse-proxy') {
    return {
      name: '自定义端点',
      baseUrl: 'http://127.0.0.1:8000/v1',
      model: 'gpt-4o',
      apiKey: '',
      enabled: false,
      headersText: '',
      rateLimitPerMin: 6,
      riskAccepted: false
    }
  }
  return {
    name: 'OpenAI 兼容端点',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    apiKey: '',
    enabled: true,
    headersText: '',
    rateLimitPerMin: 0,
    riskAccepted: false
  }
}

/** 每行一个 `Name: Value` */
function parseHeaders(textValue: string): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const line of textValue.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const index = trimmed.indexOf(':')
    if (index <= 0) continue
    headers[trimmed.slice(0, index).trim()] = trimmed.slice(index + 1).trim()
  }
  return headers
}

function stringifyHeaders(headers: Record<string, string>): string {
  return Object.entries(headers)
    .map(([key, value]) => `${key}: ${value}`)
    .join('\n')
}

const META: Record<ProviderKind, { title: string; desc: string }> = {
  'openai-compatible': {
    title: '官方 API（BYOK）',
    desc: '密钥经系统级加密后仅保存在本机；正文只会发送到你在下面填写的接口地址。'
  },
  'custom-reverse-proxy': {
    title: '自定义反代',
    desc: '使用第三方转发或自建反代时填写；首次保存前需确认使用须知。格式与官方 API 一致。'
  }
}

/**
 * M18 模型页的端点配置卡片（一页式）：
 *   已有端点列表 → 选中编辑 / 新增 → 表单（两列网格）→ 保存 / 测试连接。
 */
export default function ProviderPanel({ kind }: { kind: ProviderKind }) {
  const providers = useAppStore((s) => s.providers)
  const loading = useAppStore((s) => s.loading)
  const saveProvider = useAppStore((s) => s.saveProvider)
  const removeProvider = useAppStore((s) => s.removeProvider)
  const testProvider = useAppStore((s) => s.testProvider)

  const list = useMemo(() => providers.filter((item) => item.kind === kind), [providers, kind])
  const [form, setForm] = useState<ProviderForm>(() => defaultForm(kind))
  const [testResult, setTestResult] = useState<ProviderTestResult | null>(null)
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    setForm(defaultForm(kind))
    setTestResult(null)
  }, [kind])

  const meta = META[kind]
  const isProxy = kind === 'custom-reverse-proxy'
  const proxyRiskUnconfirmed = isProxy && !form.riskAccepted
  const editing = form.id !== undefined

  const selectProvider = (item: (typeof list)[number]): void => {
    setTestResult(null)
    setForm({
      id: item.id,
      name: item.name,
      baseUrl: item.baseUrl,
      model: item.model,
      apiKey: '',
      enabled: item.enabled,
      headersText: stringifyHeaders(item.headers),
      rateLimitPerMin: item.rateLimitPerMin,
      riskAccepted: item.riskAccepted
    })
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setTestResult(null)
    if (proxyRiskUnconfirmed) return
    await saveProvider({
      id: form.id,
      kind,
      name: form.name,
      baseUrl: form.baseUrl,
      model: form.model,
      apiKey: form.apiKey.trim() ? form.apiKey.trim() : undefined,
      enabled: form.enabled,
      headers: parseHeaders(form.headersText),
      rateLimitPerMin: form.rateLimitPerMin,
      riskAccepted: form.riskAccepted
    })
    setForm({ ...defaultForm(kind), name: form.name, baseUrl: form.baseUrl, model: form.model, enabled: form.enabled })
  }

  const handleTest = async () => {
    setTestResult(null)
    setTesting(true)
    try {
      const result = await testProvider({
        id: form.id,
        kind,
        name: form.name,
        baseUrl: form.baseUrl,
        model: form.model,
        apiKey: form.apiKey.trim() ? form.apiKey.trim() : undefined,
        headers: parseHeaders(form.headersText)
      })
      setTestResult(result)
    } finally {
      setTesting(false)
    }
  }

  const currentSaved = editing ? list.find((item) => item.id === form.id) : null

  return (
    <section className="rounded-card border border-ink-border bg-ink-surface p-5 shadow-card">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink-text">{meta.title}</h2>
          <p className="mt-1 text-xs leading-5 text-ink-muted">{meta.desc}</p>
        </div>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            setForm(defaultForm(kind))
            setTestResult(null)
          }}
        >
          + 新增端点
        </Button>
      </header>

      {list.length > 0 && (
        <div className="mt-4 flex flex-col gap-1.5">
          {list.map((item) => (
            <div
              key={item.id}
              className={cn(
                'transition-ink flex items-center gap-2 rounded-control border px-3 py-2 text-xs',
                form.id === item.id
                  ? 'border-ink-primary bg-ink-primary-soft'
                  : 'border-ink-border bg-ink-surface-2 hover:border-ink-border-strong'
              )}
            >
              <button type="button" onClick={() => selectProvider(item)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                <span className="shrink-0 font-medium text-ink-text">{item.name}</span>
                <span className="min-w-0 truncate font-mono text-ink-muted">{item.model}</span>
                <span
                  className={cn(
                    'shrink-0 rounded-md border px-1.5 py-0.5 text-[11px] leading-4 font-medium',
                    item.enabled
                      ? 'border-ink-success-border bg-ink-success-soft text-ink-success'
                      : 'border-ink-border bg-ink-surface text-ink-subtle'
                  )}
                >
                  {item.enabled ? '启用中' : '已停用'}
                </span>
                <span className="shrink-0 text-ink-subtle">{item.hasApiKey ? '已保存密钥' : '无密钥'}</span>
              </button>
              <button
                type="button"
                onClick={() => void removeProvider(item.id)}
                className="transition-ink shrink-0 rounded-md px-1.5 py-0.5 text-ink-subtle hover:bg-ink-surface hover:text-ink-danger"
              >
                删除
              </button>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
        {!isProxy && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs text-ink-subtle">快速填充：</span>
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setForm({ ...form, baseUrl: preset.baseUrl, model: preset.model })}
                className="transition-ink rounded-full border border-ink-border bg-ink-surface px-2.5 py-1 text-xs text-ink-muted hover:border-ink-primary-border hover:bg-ink-primary-soft hover:text-ink-primary"
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}

        {isProxy && (
          <div className="rounded-card border border-ink-warning-border bg-ink-warning-soft p-3.5 text-xs leading-5 text-ink-text">
            <p className="font-semibold">使用须知</p>
            <p className="mt-1 text-ink-muted">
              Inkwell 只提供「自定义 OpenAI 兼容端点」这一通用接入能力：填写 Base URL、模型名与可选请求头即可。
              端点的可用性、稳定性与合规性由你自行负责，Inkwell 不作任何担保，也不将本路径作为推荐用法。
            </p>
            <label className="mt-2.5 flex items-center gap-2 text-ink-text">
              <input
                type="checkbox"
                checked={form.riskAccepted}
                onChange={(event) => setForm({ ...form, riskAccepted: event.target.checked })}
                className="h-4 w-4 accent-ink-primary"
              />
              我已阅读并确认上述说明，自愿使用该端点
            </label>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          <Labeled label="显示名称">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={INPUT_CLASS} />
          </Labeled>
          <Labeled label="接口地址" hint="填到 /v1 即可">
            <input
              value={form.baseUrl}
              onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
              className={`${INPUT_CLASS} font-mono`}
            />
          </Labeled>
          <Labeled label="模型名">
            <input
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
              className={`${INPUT_CLASS} font-mono`}
            />
          </Labeled>
          <Labeled label="API 密钥" hint={editing ? '留空沿用已保存密钥' : undefined}>
            <input
              type="password"
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              placeholder="sk-…"
              className={`${INPUT_CLASS} font-mono`}
            />
          </Labeled>
        </div>

        {isProxy && (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            <Labeled label="自定义请求头" hint="每行一个 Name: Value">
              <textarea
                rows={2}
                value={form.headersText}
                onChange={(e) => setForm({ ...form, headersText: e.target.value })}
                placeholder={'X-Api-Version: 2024-01\nX-Organization: my-org'}
                className={`${INPUT_CLASS} resize-none font-mono text-xs`}
              />
            </Labeled>
            <Labeled label="限速（每分钟请求数）" hint="0 表示不限速；建议 3–10">
              <input
                type="number"
                min={0}
                max={6000}
                value={form.rateLimitPerMin}
                onChange={(e) => setForm({ ...form, rateLimitPerMin: Number(e.target.value) || 0 })}
                className={INPUT_CLASS}
              />
            </Labeled>
          </div>
        )}

        <label className="flex items-center gap-2 text-xs text-ink-muted">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
            className="h-4 w-4 accent-ink-primary"
          />
          启用该端点（保存后立即参与生成）
        </label>

        <footer className="flex flex-wrap items-center gap-2 border-t border-ink-border pt-3.5">
          {currentSaved ? (
            <Badge tone={currentSaved.enabled ? 'success' : 'neutral'}>
              {currentSaved.enabled ? '已保存 · 启用中' : '已保存 · 已停用'}
            </Badge>
          ) : (
            <Badge>未保存</Badge>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" variant="secondary" loading={testing} disabled={loading} onClick={() => void handleTest()}>
              测试连接
            </Button>
            <Button size="sm" type="submit" variant="primary" loading={loading} disabled={proxyRiskUnconfirmed}>
              保存
            </Button>
          </div>
        </footer>

        {proxyRiskUnconfirmed && <p className="text-xs text-ink-warning">需先勾选并确认使用须知后才能保存。</p>}

        {testResult && (
          <p
            className={cn(
              'rounded-control px-3 py-2 text-xs',
              testResult.ok ? 'bg-ink-success-soft text-ink-success' : 'bg-ink-danger-soft text-ink-danger'
            )}
          >
            {testResult.ok ? '✓ ' : '✗ '}
            {testResult.message}
            {testResult.ok ? `（${testResult.latencyMs} ms）` : ''}
          </p>
        )}
      </form>
    </section>
  )
}
