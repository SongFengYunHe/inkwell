import type { Project } from '@shared/types'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import ThemeToggle from '../components/ThemeToggle'
import { IconBook, IconModel, IconMore, IconPlus, IconSettings } from '../components/workspace/icons'
import { Button, cn, confirmDialog, INPUT_CLASS, Labeled, Loading, Modal } from '../components/ui'
import { findGenreTemplate, loadGenreTemplates } from '../data/genres'
import { useAppStore } from '../stores/appStore'

interface ProjectStats {
  briefed: number
  written: number
  words: number
  lastEditedAt: number
}

function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diff = Math.max(0, now - timestamp)
  const minute = 60_000
  const hour = 60 * minute
  const day = 24 * hour
  if (diff < minute) return '刚刚'
  if (diff < hour) return `${Math.floor(diff / minute)} 分钟前`
  if (diff < day) return `${Math.floor(diff / hour)} 小时前`
  if (diff < 2 * day) return '昨天'
  if (diff < 30 * day) return `${Math.floor(diff / day)} 天前`
  return new Date(timestamp).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}

function formatWords(words: number): string {
  if (words >= 10000) return `${(words / 10000).toFixed(1)} 万字`
  return `${words.toLocaleString('en-US')} 字`
}

/** 新建项目向导（轻量）：书名 / 题材 / 计划章数 / 一句话灵感 + 可选 AI 生成设定·大纲·细纲 */
function CreateProjectModal({ onClose }: { onClose: () => void }) {
  const loading = useAppStore((s) => s.loading)
  const createProject = useAppStore((s) => s.createProject)

  const templates = useMemo(() => loadGenreTemplates(), [])
  const [name, setName] = useState('')
  const [genre, setGenre] = useState(templates[0]?.name ?? '玄幻')
  const [totalChapters, setTotalChapters] = useState(templates[0]?.chapters ?? 100)
  const [premise, setPremise] = useState('')
  const [generate, setGenerate] = useState(true)

  const template = findGenreTemplate(genre)
  const hasPremise = premise.trim().length > 0
  const willGenerate = generate && hasPremise

  const handleGenreChange = (value: string): void => {
    setGenre(value)
    const next = findGenreTemplate(value)
    if (next) setTotalChapters(next.chapters)
  }

  const submit = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault()
    if (!name.trim()) return
    await createProject({
      name: name.trim(),
      genre,
      totalChapters,
      premise: premise.trim(),
      style: template?.style,
      generate: willGenerate
    })
    onClose()
  }

  return (
    <Modal
      title="新建项目"
      description="先定下书名和一句话，设定、大纲与细纲都可以让向导代劳。"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={loading} disabled={!name.trim()} onClick={() => void submit()}>
            {willGenerate ? '创建并生成大纲' : '创建项目'}
          </Button>
        </>
      }
    >
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3.5">
        <Labeled label="书名">
          <input
            data-autofocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：山海遗剑"
            className={INPUT_CLASS}
          />
        </Labeled>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <Labeled label="题材">
            <select value={genre} onChange={(event) => handleGenreChange(event.target.value)} className={INPUT_CLASS}>
              {templates.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </select>
          </Labeled>
          <Labeled label="计划章数">
            <input
              type="number"
              min={1}
              max={10000}
              value={totalChapters}
              onChange={(event) => setTotalChapters(Number(event.target.value) || 1)}
              className={INPUT_CLASS}
            />
          </Labeled>
        </div>
        {template && <p className="-mt-1.5 text-[11px] text-ink-subtle">文风建议：{template.style}</p>}

        <Labeled label="一句话灵感" hint="可稍后再写">
          <textarea
            rows={3}
            value={premise}
            onChange={(event) => setPremise(event.target.value)}
            placeholder="少年在山道上捡到一柄会说话的断剑……"
            className={`${INPUT_CLASS} resize-none`}
          />
        </Labeled>

        <label
          className={cn(
            'flex items-start gap-2.5 rounded-card border border-ink-border bg-ink-surface-2 p-3 text-xs leading-5 text-ink-muted',
            !hasPremise && 'opacity-70'
          )}
        >
          <input
            type="checkbox"
            checked={willGenerate}
            disabled={!hasPremise}
            onChange={(event) => setGenerate(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-ink-primary"
          />
          <span>
            <span className="font-medium text-ink-text">创建后用一句话生成设定、大纲与逐章细纲</span>
            <br />
            可随时中止，之后也能在项目里的「设定与大纲」继续。
          </span>
        </label>
      </form>
    </Modal>
  )
}

function RenameProjectModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const loading = useAppStore((s) => s.loading)
  const updateProject = useAppStore((s) => s.updateProject)
  const [name, setName] = useState(project.name)

  const submit = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault()
    const next = name.trim()
    if (!next) return
    if (next !== project.name) await updateProject({ id: project.id, name: next })
    onClose()
  }

  return (
    <Modal
      title="重命名项目"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={loading} disabled={!name.trim()} onClick={() => void submit()}>
            保存
          </Button>
        </>
      }
    >
      <form onSubmit={(event) => void submit(event)}>
        <Labeled label="书名">
          <input
            data-autofocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            className={INPUT_CLASS}
          />
        </Labeled>
      </form>
    </Modal>
  )
}

/**
 * M18 书架（启动落地页）：
 *   顶栏（Inkwell / 模型 / 设置 / 主题） + 「我的书」标题与新建按钮 +
 *   项目卡片（进度条 / 已写章数与字数 / 上次编辑时间 / ⋯ 重命名·删除）+ 空态引导。
 */
export default function Bookshelf() {
  const projects = useAppStore((s) => s.projects)
  const loading = useAppStore((s) => s.loading)
  const openProject = useAppStore((s) => s.openProject)
  const removeProject = useAppStore((s) => s.removeProject)
  const setView = useAppStore((s) => s.setView)

  const [createOpen, setCreateOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<Project | null>(null)
  const [menu, setMenu] = useState<{ id: number; x: number; y: number } | null>(null)
  const [stats, setStats] = useState<Record<number, ProjectStats>>({})

  // 书架卡片上的进度信息（细纲 / 已写 / 字数 / 最近编辑时间）按需拉取
  useEffect(() => {
    let cancelled = false
    const load = async (): Promise<void> => {
      const next: Record<number, ProjectStats> = {}
      await Promise.all(
        projects.map(async (project) => {
          try {
            const [briefs, drafts] = await Promise.all([
              window.inkwell.brief.list(project.id),
              window.inkwell.draft.list(project.id)
            ])
            const latest = new Map<number, { version: number; wordCount: number; updatedAt: number }>()
            for (const draft of drafts) {
              const current = latest.get(draft.chapterNo)
              if (!current || draft.version > current.version) {
                latest.set(draft.chapterNo, {
                  version: draft.version,
                  wordCount: draft.wordCount,
                  updatedAt: draft.updatedAt
                })
              }
            }
            const written = [...latest.values()].filter((item) => item.wordCount > 0).length
            const words = [...latest.values()].reduce((sum, item) => sum + item.wordCount, 0)
            let lastEditedAt = project.updatedAt
            for (const brief of briefs) lastEditedAt = Math.max(lastEditedAt, brief.updatedAt)
            for (const item of latest.values()) lastEditedAt = Math.max(lastEditedAt, item.updatedAt)
            next[project.id] = { briefed: briefs.length, written, words, lastEditedAt }
          } catch {
            next[project.id] = {
              briefed: 0,
              written: 0,
              words: 0,
              lastEditedAt: project.updatedAt
            }
          }
        })
      )
      if (!cancelled) setStats(next)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [projects])

  const handleRemove = async (project: Project): Promise<void> => {
    setMenu(null)
    if (
      !(await confirmDialog({
        title: '删除项目',
        message: `确定删除「${project.name}」？项目下的细纲与正文会一并删除，且不可恢复。`,
        variant: 'danger'
      }))
    ) {
      return
    }
    await removeProject(project.id)
  }

  const renderCard = (project: Project) => {
    const info = stats[project.id]
    const written = info?.written ?? 0
    const percent = Math.min(100, Math.round((written / Math.max(1, project.totalChapters)) * 100))
    const footLeft = info
      ? written > 0
        ? `已写 ${written} 章 · ${formatWords(info.words)}`
        : info.briefed > 0
          ? `细纲 ${info.briefed} 章 · 尚未动笔`
          : '尚未开始'
      : '…'

    return (
      <article
        key={project.id}
        role="button"
        tabIndex={0}
        aria-label={`打开项目「${project.name}」`}
        onClick={() => void openProject(project.id)}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            void openProject(project.id)
          }
        }}
        className="transition-ink group relative flex cursor-pointer flex-col gap-3 rounded-card border border-ink-border bg-ink-surface p-[18px] shadow-card hover:-translate-y-px hover:border-ink-border-strong focus-visible:ring-2 focus-visible:ring-ink-primary/40 focus-visible:outline-none"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="truncate text-[15px] font-semibold tracking-tight text-ink-text">{project.name}</h3>
            <p className="mt-1 text-xs text-ink-muted">
              {project.genre || '未设题材'} · 计划 {project.totalChapters} 章
            </p>
          </div>
          <button
            type="button"
            aria-label={`「${project.name}」更多操作`}
            title="更多操作"
            onClick={(event) => {
              event.stopPropagation()
              const rect = event.currentTarget.getBoundingClientRect()
              setMenu({
                id: project.id,
                x: Math.max(8, Math.min(rect.right - 150, window.innerWidth - 164)),
                y: rect.bottom + 4
              })
            }}
            className="transition-ink -mt-1 -mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-control text-ink-subtle hover:bg-ink-surface-2 hover:text-ink-text"
          >
            <IconMore className="h-4 w-4" />
          </button>
        </div>

        <div className="h-1 overflow-hidden rounded-full bg-ink-surface-3" aria-hidden="true">
          <div className="h-full rounded-full bg-ink-primary" style={{ width: `${percent}%` }} />
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-ink-subtle">
          <span className="min-w-0 truncate tabular-nums">{footLeft}</span>
          <span className="shrink-0 tabular-nums">{formatRelativeTime(info?.lastEditedAt ?? project.updatedAt)}</span>
        </div>
      </article>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-bg text-ink-text">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-ink-border bg-ink-surface px-4">
        <div className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-ink-text">
          <span className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-md bg-ink-primary text-xs font-bold text-ink-on-primary">
            I
          </span>
          Inkwell
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button size="sm" variant="ghost" onClick={() => setView('model')}>
            <IconModel className="h-3.5 w-3.5" />
            模型
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setView('settings')}>
            <IconSettings className="h-3.5 w-3.5" />
            设置
          </Button>
          <ThemeToggle />
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-6 px-8 py-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-ink-text">我的书</h1>
              <p className="mt-1.5 text-[13px] text-ink-muted">本地优先 · 写好大纲与细纲，剩下的交给连写。</p>
            </div>
            <Button variant="primary" onClick={() => setCreateOpen(true)}>
              <IconPlus className="h-4 w-4" />
              新建项目
            </Button>
          </div>

          {projects.length === 0 ? (
            loading ? (
              <Loading label="正在读取书架…" />
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 rounded-panel border border-dashed border-ink-border-strong bg-ink-surface/60 px-6 py-16 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink-primary-soft text-ink-primary">
                  <IconBook className="h-5 w-5" />
                </span>
                <h2 className="text-sm font-semibold text-ink-text">还没有书</h2>
                <p className="max-w-sm text-xs leading-5 text-ink-muted">
                  写下一句话灵感，开始你的第一部长篇；设定、大纲与细纲可以让向导代劳。
                </p>
                <Button variant="primary" size="sm" className="mt-1" onClick={() => setCreateOpen(true)}>
                  <IconPlus className="h-3.5 w-3.5" />
                  新建项目
                </Button>
              </div>
            )
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {projects.map(renderCard)}
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="transition-ink flex min-h-[148px] flex-col items-center justify-center gap-2 rounded-card border border-dashed border-ink-border-strong bg-transparent p-5 text-center text-ink-muted hover:border-ink-primary hover:bg-ink-primary-soft hover:text-ink-primary"
                >
                  <IconPlus className="h-5 w-5" />
                  <span className="text-[13px] font-medium">新建项目</span>
                  <span className="text-[11px] text-ink-subtle">从一句话灵感开始</span>
                </button>
              </div>
              <p className="flex items-center gap-2 text-xs text-ink-subtle">
                <span className="h-1.5 w-1.5 rounded-full bg-ink-success" aria-hidden="true" />
                数据只保存在本机 · 删除项目不可恢复
              </p>
            </>
          )}
        </div>
      </main>

      {createOpen && <CreateProjectModal onClose={() => setCreateOpen(false)} />}
      {renameTarget && <RenameProjectModal project={renameTarget} onClose={() => setRenameTarget(null)} />}

      {menu && (
        <>
          <div
            className="fixed inset-0 z-40"
            onMouseDown={() => setMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault()
              setMenu(null)
            }}
          />
          <div
            role="menu"
            style={{ left: menu.x, top: menu.y }}
            className="animate-fade-in fixed z-50 w-[152px] rounded-card border border-ink-border bg-ink-surface p-1 shadow-overlay"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = projects.find((item) => item.id === menu.id) ?? null
                setMenu(null)
                if (target) setRenameTarget(target)
              }}
              className="transition-ink flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-xs text-ink-text hover:bg-ink-surface-2"
            >
              重命名
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = projects.find((item) => item.id === menu.id) ?? null
                if (target) void handleRemove(target)
              }}
              className="transition-ink flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-xs text-ink-danger hover:bg-ink-danger-soft"
            >
              删除项目
            </button>
          </div>
        </>
      )}
    </div>
  )
}
