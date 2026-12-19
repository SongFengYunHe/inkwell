import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import CharacterPanel from '../components/CharacterPanel'
import ExportDialog from '../components/ExportDialog'
import MemoryPanel from '../components/MemoryPanel'
import OutlinePanel from '../components/OutlinePanel'
import ThemeToggle from '../components/ThemeToggle'
import VolumePanel from '../components/VolumePanel'
import WizardBanner from '../components/WizardBanner'
import Binder from '../components/workspace/Binder'
import BriefEditor from '../components/workspace/BriefEditor'
import DraftEditor from '../components/workspace/DraftEditor'
import PipelineDialog from '../components/workspace/PipelineDialog'
import { PipelineFooter, PipelineResumeBar } from '../components/workspace/PipelineFooter'
import { IconBack, IconExport, IconModel, IconPlay, IconSettings } from '../components/workspace/icons'
import type { ChapterTab, DocKey, FooterSlots } from '../components/workspace/types'
import { Button, cn, Splitter } from '../components/ui'
import { isTypingContext, matchesShortcut } from '../shortcuts'
import { useAppStore } from '../stores/appStore'

const BINDER_WIDTH_DEFAULT = 260
const BINDER_WIDTH_MIN = 160
const BINDER_WIDTH_MAX = 360

const DOC_HEADER: Record<DocKey, { title: string; desc: string }> = {
  outline: { title: '设定与大纲', desc: '故事前提、世界观、主角、金手指、文风与总大纲；可由 AI 一句话生成' },
  volumes: { title: '分卷管理', desc: '为每一卷填写卷名与卷梗概，导出成书会使用卷名' },
  characters: { title: '人物卡', desc: '角色基础设定与当前状态，可手工修正，改完即进入写作上下文' },
  truth: { title: '真相文件', desc: '由正文沉淀而来的世界状态、伏笔、角色矩阵与章节摘要链' }
}

interface WsPrefs {
  binderWidth: number
  binderCollapsed: boolean
  chapterTab: ChapterTab
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, Math.round(value)))
}

function parseWsPrefs(raw: string | undefined): Partial<WsPrefs> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as Partial<WsPrefs>
    if (!parsed || typeof parsed !== 'object') return {}
    return {
      binderWidth:
        typeof parsed.binderWidth === 'number' ? clamp(parsed.binderWidth, BINDER_WIDTH_MIN, BINDER_WIDTH_MAX) : undefined,
      binderCollapsed: typeof parsed.binderCollapsed === 'boolean' ? parsed.binderCollapsed : undefined,
      chapterTab: parsed.chapterTab === 'brief' || parsed.chapterTab === 'draft' ? parsed.chapterTab : undefined
    }
  } catch {
    return {}
  }
}

const RESUME_STATUSES = new Set(['paused', 'interrupted', 'failed'])

/**
 * M17 工作区骨架（传统写作软件式）：
 *
 *   极简单行顶栏（← 书架 / 书名双击改名 / 连写 · 导出 · 模型 · 设置 · 主题）
 *   ├─ 左侧 Binder（书稿：卷 → 章；资料：设定与大纲 / 分卷管理 / 人物卡 / 真相文件）
 *   └─ 中间编辑区（选章：顶部「细纲 | 正文」两段式 Tab；选资料：整页面板）
 *        └─ 底部操作条（由编辑器 portal 注入按钮与状态；连写时变为状态条 / 断点续跑条）
 *
 * 不再有右栏、布局预设、跟随阶段、命令面板、习惯排序与专注模式开关。
 */
export default function Workspace() {
  const projects = useAppStore((s) => s.projects)
  const activeProjectId = useAppStore((s) => s.activeProjectId)
  const briefs = useAppStore((s) => s.briefs)
  const drafts = useAppStore((s) => s.drafts)
  const providers = useAppStore((s) => s.providers)
  const loadProviders = useAppStore((s) => s.loadProviders)
  const currentChapterNo = useAppStore((s) => s.currentChapterNo)
  const setCurrentChapter = useAppStore((s) => s.setCurrentChapter)
  const backToBookshelf = useAppStore((s) => s.backToBookshelf)
  const setView = useAppStore((s) => s.setView)
  const updateProject = useAppStore((s) => s.updateProject)
  const prefs = useAppStore((s) => s.prefs)
  const prefsLoaded = useAppStore((s) => s.prefsLoaded)
  const setPref = useAppStore((s) => s.setPref)
  const pipeline = useAppStore((s) => s.pipeline)
  const lastRun = useAppStore((s) => s.lastRun)

  const project = projects.find((item) => item.id === activeProjectId) ?? null
  const projectId = project?.id ?? null
  const prefKey = `ws:${projectId ?? 'default'}`

  useEffect(() => {
    void loadProviders()
  }, [loadProviders])

  /* ----------------------------- 状态 ----------------------------- */

  const [docKey, setDocKey] = useState<DocKey | null>(null)
  const [chapterTab, setChapterTab] = useState<ChapterTab>('brief')
  const [binderWidth, setBinderWidth] = useState(BINDER_WIDTH_DEFAULT)
  const [binderCollapsed, setBinderCollapsed] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [pipelineDialog, setPipelineDialog] = useState<{ fromCh: number } | null>(null)
  const [newChapterSignal, setNewChapterSignal] = useState(0)
  const [footerLeft, setFooterLeft] = useState<HTMLDivElement | null>(null)
  const [footerRight, setFooterRight] = useState<HTMLDivElement | null>(null)
  const slots = useMemo<FooterSlots>(() => ({ left: footerLeft, right: footerRight }), [footerLeft, footerRight])

  const [editingName, setEditingName] = useState(false)
  const [nameDraft, setNameDraft] = useState('')

  /* ----------------------------- 布局记忆（ui_pref: ws:<projectId>） ----------------------------- */

  const hydratedFor = useRef<number | null>(null)
  const skipPersist = useRef(false)

  useEffect(() => {
    if (projectId === null || !prefsLoaded || hydratedFor.current === projectId) return
    skipPersist.current = true
    const parsed = parseWsPrefs(prefs[prefKey])
    setBinderWidth(parsed.binderWidth ?? BINDER_WIDTH_DEFAULT)
    setBinderCollapsed(parsed.binderCollapsed ?? false)
    const hasDraft = drafts.some((item) => item.chapterNo === currentChapterNo && item.wordCount > 0)
    setChapterTab(parsed.chapterTab ?? (hasDraft ? 'draft' : 'brief'))
    hydratedFor.current = projectId
  }, [projectId, prefsLoaded, prefs, prefKey, drafts, currentChapterNo])

  useEffect(() => {
    if (projectId === null || !prefsLoaded || hydratedFor.current !== projectId) return
    if (skipPersist.current) {
      skipPersist.current = false
      return
    }
    const timer = window.setTimeout(() => {
      setPref(prefKey, JSON.stringify({ binderWidth, binderCollapsed, chapterTab }))
    }, 350)
    return () => window.clearTimeout(timer)
  }, [binderWidth, binderCollapsed, chapterTab, projectId, prefKey, prefsLoaded, setPref])

  /* ----------------------------- 章节操作 ----------------------------- */

  const chapterNos = useMemo(() => {
    const set = new Set<number>()
    briefs.forEach((item) => set.add(item.chapterNo))
    drafts.forEach((item) => set.add(item.chapterNo))
    return [...set].sort((a, b) => a - b)
  }, [briefs, drafts])

  const handleSelectChapter = useCallback(
    (chapterNo: number) => {
      setDocKey(null)
      setCurrentChapter(chapterNo)
    },
    [setCurrentChapter]
  )

  const handleNewChapter = useCallback(() => {
    const next = Math.max(chapterNos[chapterNos.length - 1] ?? 0, currentChapterNo) + 1
    setDocKey(null)
    setCurrentChapter(next)
    setChapterTab('brief')
    setNewChapterSignal((value) => value + 1)
  }, [chapterNos, currentChapterNo, setCurrentChapter])

  const openPipelineDialog = useCallback((fromCh: number) => {
    setPipelineDialog({ fromCh })
  }, [])

  /* ----------------------------- 快捷键（工作区级） ----------------------------- */

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (matchesShortcut(event, 'Ctrl+N')) {
        event.preventDefault()
        handleNewChapter()
        return
      }
      if (matchesShortcut(event, 'Ctrl+E')) {
        event.preventDefault()
        setExportOpen(true)
        return
      }
      if (isTypingContext(event.target)) return
      if (matchesShortcut(event, 'Alt+↑') || matchesShortcut(event, 'Alt+↓')) {
        const dir = matchesShortcut(event, 'Alt+↑') ? -1 : 1
        const target =
          dir < 0
            ? [...chapterNos].reverse().find((no) => no < currentChapterNo)
            : chapterNos.find((no) => no > currentChapterNo)
        if (target !== undefined) {
          event.preventDefault()
          setDocKey(null)
          setCurrentChapter(target)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [chapterNos, currentChapterNo, handleNewChapter, setCurrentChapter])

  /* ----------------------------- 名称编辑 ----------------------------- */

  const startEditName = (): void => {
    if (!project) return
    setNameDraft(project.name)
    setEditingName(true)
  }

  const commitName = async (): Promise<void> => {
    if (!project || !editingName) return
    setEditingName(false)
    const next = nameDraft.trim()
    if (!next || next === project.name) return
    await updateProject({ id: project.id, name: next })
  }

  if (!project) {
    return <div className="flex flex-1 items-center justify-center text-sm text-ink-muted">加载项目…</div>
  }

  const hasProvider = providers.some((item) => item.enabled)
  const writtenChapters = new Set(drafts.filter((item) => item.wordCount > 0).map((item) => item.chapterNo)).size
  const currentBrief = briefs.find((item) => item.chapterNo === currentChapterNo) ?? null
  const chapterTitle = currentBrief?.title || '（未命名）'
  const docActive = docKey !== null
  const draftActive = !docActive && chapterTab === 'draft'
  const briefActive = !docActive && chapterTab === 'brief'
  const resumable = pipeline === null && lastRun !== null && RESUME_STATUSES.has(lastRun.status) ? lastRun : null
  const hideSlots = pipeline !== null || resumable !== null

  return (
    <div className="flex h-full min-h-0 flex-col bg-ink-bg text-ink-text">
      {/* 极简单行顶栏 */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-ink-border bg-ink-surface px-3">
        <Button size="sm" variant="ghost" className="-ml-1" onClick={backToBookshelf}>
          <IconBack className="h-4 w-4" />
          书架
        </Button>

        {editingName ? (
          <input
            autoFocus
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={() => void commitName()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void commitName()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                setNameDraft(project.name)
                setEditingName(false)
              }
            }}
            className="h-8 w-56 rounded-control border border-ink-primary bg-ink-surface px-2.5 text-sm font-semibold text-ink-text ring-2 ring-ink-primary/15 outline-none"
          />
        ) : (
          <button
            type="button"
            onDoubleClick={startEditName}
            title="双击改名"
            className="max-w-[280px] truncate rounded-control px-1.5 py-1 text-sm font-semibold text-ink-text hover:bg-ink-surface-2"
          >
            {project.name}
          </button>
        )}

        <span className="hidden truncate text-xs tabular-nums text-ink-subtle md:inline">
          已写 {writtenChapters} / {project.totalChapters} 章
        </span>

        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => openPipelineDialog(currentChapterNo)}>
            <IconPlay className="h-3.5 w-3.5" />
            连写
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setExportOpen(true)}>
            <IconExport className="h-3.5 w-3.5" />
            导出
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setView('settings')}>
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

      {/* 未配置模型提示卡片（顶栏下方） */}
      {!hasProvider && (
        <div className="flex shrink-0 items-center gap-2.5 border-b border-ink-primary-border bg-ink-primary-soft px-4 py-2 text-xs text-ink-text">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ink-primary" aria-hidden="true" />
          <span className="min-w-0 truncate">尚未配置模型，配置后即可生成正文与细纲</span>
          <button
            type="button"
            onClick={() => setView('settings')}
            className="ml-auto shrink-0 font-medium text-ink-primary hover:underline"
          >
            去配置 →
          </button>
        </div>
      )}

      <WizardBanner />

      <div className="flex min-h-0 flex-1">
        <Binder
          project={project}
          docKey={docKey}
          collapsed={binderCollapsed}
          width={binderWidth}
          onSelectChapter={handleSelectChapter}
          onSelectDoc={(key) => setDocKey(key)}
          onNewChapter={handleNewChapter}
          onPipelineFrom={openPipelineDialog}
          onToggleCollapse={() => setBinderCollapsed((value) => !value)}
        />
        {!binderCollapsed && (
          <Splitter
            side="right"
            label="调整目录宽度"
            onDrag={(delta) => setBinderWidth((value) => clamp(value + delta, BINDER_WIDTH_MIN, BINDER_WIDTH_MAX))}
          />
        )}

        <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-ink-bg">
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
            {/* 章节编辑区：始终挂载（只切显隐），切换 Tab / 查看资料都不丢未保存内容 */}
            <div className={cn('min-h-0 flex-1 flex-col', docActive ? 'hidden' : 'flex')}>
              <div className="flex shrink-0 items-center justify-between gap-4 border-b border-ink-border bg-ink-surface px-6 py-3">
                <div className="min-w-0 flex-1">
                  <h1 className="truncate text-[15px] font-semibold text-ink-text">
                    第 {currentChapterNo} 章 · {chapterTitle}
                  </h1>
                </div>
                <div
                  role="tablist"
                  aria-label="章节面板"
                  className="inline-flex shrink-0 rounded-[9px] border border-ink-border bg-ink-surface-2 p-[3px]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={chapterTab === 'brief'}
                    onClick={() => setChapterTab('brief')}
                    className={cn(
                      'transition-ink h-[26px] rounded-md px-3.5 text-[12.5px] font-medium focus-visible:ring-2 focus-visible:ring-ink-primary/40 focus-visible:outline-none',
                      chapterTab === 'brief'
                        ? 'bg-ink-surface text-ink-text shadow-card'
                        : 'text-ink-muted hover:text-ink-text'
                    )}
                  >
                    细纲
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={chapterTab === 'draft'}
                    onClick={() => setChapterTab('draft')}
                    className={cn(
                      'transition-ink h-[26px] rounded-md px-3.5 text-[12.5px] font-medium focus-visible:ring-2 focus-visible:ring-ink-primary/40 focus-visible:outline-none',
                      chapterTab === 'draft'
                        ? 'bg-ink-surface text-ink-text shadow-card'
                        : 'text-ink-muted hover:text-ink-text'
                    )}
                  >
                    正文
                  </button>
                </div>
              </div>

              <div className="relative min-h-0 flex-1 overflow-hidden">
                <DraftEditor active={draftActive} slots={slots} />
                <BriefEditor active={briefActive} slots={slots} newChapterSignal={newChapterSignal} />
              </div>
            </div>

            {/* 资料面板（整页） */}
            {docKey !== null && (
              <>
                <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink-border bg-ink-surface px-6 py-3">
                  <div className="min-w-0">
                    <h1 className="text-[15px] font-semibold text-ink-text">{DOC_HEADER[docKey].title}</h1>
                    <p className="mt-0.5 text-xs text-ink-subtle">{DOC_HEADER[docKey].desc}</p>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {docKey === 'outline' && (
                    <div className="mx-auto w-full max-w-[920px] px-8 py-6">
                      <OutlinePanel />
                    </div>
                  )}
                  {docKey === 'volumes' && (
                    <div className="mx-auto w-full max-w-[840px] px-8 py-6">
                      <div className="rounded-card border border-ink-border bg-ink-surface p-5 shadow-card">
                        <VolumePanel projectId={project.id} />
                      </div>
                    </div>
                  )}
                  {docKey === 'characters' && (
                    <div className="mx-auto w-full max-w-[920px] px-8 py-6">
                      <CharacterPanel projectId={project.id} />
                    </div>
                  )}
                  {docKey === 'truth' && (
                    <div className="mx-auto w-full max-w-[1040px] px-8 py-6">
                      <MemoryPanel />
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          {/* 底部操作条：贴窗口底边、位于编辑区列内 */}
          <footer className="flex h-[52px] shrink-0 items-center border-t border-ink-border bg-ink-surface px-4">
            <div
              className={cn('min-w-0 flex-1 items-center justify-between gap-3', hideSlots ? 'hidden' : 'flex')}
            >
              <div ref={setFooterLeft} className="flex min-w-0 items-center gap-2" />
              <div ref={setFooterRight} className="flex shrink-0 items-center gap-2 text-xs text-ink-muted">
                {docKey !== null && (
                  <span className="tabular-nums">
                    计划 {project.totalChapters} 章 · 已写 {writtenChapters} 章
                  </span>
                )}
              </div>
            </div>
            {pipeline !== null && <PipelineFooter />}
            {pipeline === null && resumable !== null && <PipelineResumeBar />}
          </footer>
        </main>
      </div>

      {exportOpen && <ExportDialog onClose={() => setExportOpen(false)} />}
      {pipelineDialog && (
        <PipelineDialog
          defaultFrom={pipelineDialog.fromCh}
          totalChapters={project.totalChapters}
          onClose={() => setPipelineDialog(null)}
        />
      )}
    </div>
  )
}
