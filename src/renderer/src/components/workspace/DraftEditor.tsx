import type { DraftSaveInput, GenerationMode } from '@shared/types'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAppStore } from '../../stores/appStore'
import { matchesShortcut } from '../../shortcuts'
import { Button, confirmDialog, cn, Spinner, toast } from '../ui'
import { IconCheck, IconStop } from './icons'
import type { FooterSlots } from './types'

const MODE_LABEL: Record<GenerationMode, string> = {
  draft: '生成本章正文',
  continue: '续写',
  rewrite: '重写',
  polish: '润色'
}

const SOURCE_LABEL: Record<string, string> = {
  write: '生成',
  continue: '续写',
  rewrite: '重写',
  polish: '润色',
  fix: '修复',
  import: '导入'
}

function countWords(text: string): number {
  return text.replace(/\s/g, '').length
}

/**
 * M17 正文编辑区（稿纸式）。
 *
 * - 单栏限宽居中，正文用宋体排版（`.reader-body`）；
 * - 底部操作条的按钮与状态通过 portal 渲染到工作区底栏，组件内不再自画工具条；
 * - 自动保存（停止输入 1.2s）+ Ctrl+S 立即保存 + 切章 / 卸载时冲刷未保存内容；
 * - 无正文记录时也允许直接手写（首次保存自动建 v1）。
 */
export default function DraftEditor({ active, slots }: { active: boolean; slots: FooterSlots }) {
  const activeProjectId = useAppStore((s) => s.activeProjectId)
  const briefs = useAppStore((s) => s.briefs)
  const drafts = useAppStore((s) => s.drafts)
  const providers = useAppStore((s) => s.providers)
  const currentChapterNo = useAppStore((s) => s.currentChapterNo)
  const generating = useAppStore((s) => s.generating)
  const streamText = useAppStore((s) => s.streamText)
  const loading = useAppStore((s) => s.loading)
  const generate = useAppStore((s) => s.generate)
  const abortGeneration = useAppStore((s) => s.abortGeneration)
  const saveDraft = useAppStore((s) => s.saveDraft)
  const removeDraft = useAppStore((s) => s.removeDraft)
  const draftBuffers = useAppStore((s) => s.draftBuffers)
  const currentDraft = useAppStore((s) => s.currentDraft)
  const loadDraftContent = useAppStore((s) => s.loadDraftContent)
  const setDraftBuffer = useAppStore((s) => s.setDraftBuffer)

  const brief = briefs.find((item) => item.chapterNo === currentChapterNo) ?? null
  const versions = useMemo(
    () => drafts.filter((item) => item.chapterNo === currentChapterNo).sort((a, b) => b.version - a.version),
    [drafts, currentChapterNo]
  )
  const latest = versions[0] ?? null

  const [selectedVersion, setSelectedVersion] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const current = versions.find((item) => item.version === selectedVersion) ?? latest

  /** R10：列表里只有摘要，正文按章按需拉取；R4：未保存编辑按「章:版本」缓存，切章不丢 */
  const bufferKey = `${currentChapterNo}:${current?.version ?? 0}`
  const serverContent =
    current && currentDraft && currentDraft.chapterNo === currentChapterNo && currentDraft.version === current.version
      ? currentDraft.content
      : ''
  const content = draftBuffers[bufferKey] ?? serverContent
  const setContent = (value: string): void => setDraftBuffer(bufferKey, value)

  const isStreamingHere = generating !== null && generating.chapterNo === currentChapterNo
  const dirty = !isStreamingHere && content !== serverContent
  const hasProvider = providers.some((item) => item.enabled)
  const latestHasContent = (latest?.wordCount ?? 0) > 0
  const words = countWords(isStreamingHere ? streamText : content)

  useEffect(() => {
    setSelectedVersion(null)
  }, [currentChapterNo, activeProjectId])

  useEffect(() => {
    if (activeProjectId === null || current === null) return
    if (currentDraft && currentDraft.chapterNo === currentChapterNo && currentDraft.version === current.version) return
    void loadDraftContent(activeProjectId, currentChapterNo, current.version)
  }, [activeProjectId, currentChapterNo, current?.version, currentDraft, current, loadDraftContent])

  /* ------------------------------ 保存 ------------------------------ */

  const saveNow = useCallback(async (): Promise<void> => {
    if (isStreamingHere) return
    if (content === serverContent) return
    if (!current && !content.trim()) return
    setSaving(true)
    try {
      if (current) {
        await saveDraft({
          id: current.id,
          projectId: current.projectId,
          chapterNo: current.chapterNo,
          version: current.version,
          content
        })
      } else if (activeProjectId !== null) {
        await saveDraft({ projectId: activeProjectId, chapterNo: currentChapterNo, content })
      }
    } finally {
      setSaving(false)
    }
  }, [activeProjectId, content, current, currentChapterNo, isStreamingHere, saveDraft, serverContent])

  const saveNowRef = useRef(saveNow)
  saveNowRef.current = saveNow

  // 自动保存：停止输入 1.2 秒后落库
  useEffect(() => {
    if (!dirty) return
    if (!current && !content.trim()) return
    const timer = window.setTimeout(() => {
      void saveNowRef.current()
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [dirty, content, current, currentChapterNo])

  // 切章 / 切版本 / 卸载时冲刷未保存内容（直接落库，不改当前 store 以免竞态）
  const pendingMapRef = useRef<Map<string, DraftSaveInput>>(new Map())
  const pendingKey = `${activeProjectId}:${currentChapterNo}:${current?.id ?? 'new'}`
  if (dirty && !isStreamingHere && activeProjectId !== null && (current !== null || content.trim().length > 0)) {
    pendingMapRef.current.set(
      pendingKey,
      current
        ? {
            id: current.id,
            projectId: current.projectId,
            chapterNo: current.chapterNo,
            version: current.version,
            content
          }
        : { projectId: activeProjectId, chapterNo: currentChapterNo, content }
    )
  } else {
    pendingMapRef.current.delete(pendingKey)
  }

  useEffect(() => {
    return () => {
      const payload = pendingMapRef.current.get(pendingKey)
      if (!payload) return
      pendingMapRef.current.delete(pendingKey)
      void window.inkwell.draft.save(payload).catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : String(error))
      })
    }
  }, [pendingKey])

  /* ------------------------------ 生成 ------------------------------ */

  const runMode = useCallback(
    async (mode: GenerationMode): Promise<void> => {
      if (mode === 'draft' && (!brief || generating !== null || !hasProvider)) return
      if (dirty) await saveNowRef.current()
      void generate(mode)
    },
    [brief, dirty, generate, generating, hasProvider]
  )
  const runModeRef = useRef(runMode)
  runModeRef.current = runMode

  // Ctrl+S 保存 / Ctrl+Enter 生成本章（仅当前激活的编辑器响应）
  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (matchesShortcut(event, 'Ctrl+S')) {
        event.preventDefault()
        void saveNowRef.current()
      } else if (matchesShortcut(event, 'Ctrl+Enter')) {
        event.preventDefault()
        if (!brief || generating !== null || !hasProvider) return
        void runModeRef.current('draft')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, brief, generating, hasProvider])

  const handleRemove = async (): Promise<void> => {
    if (!current) return
    if (
      !(await confirmDialog({
        title: '删除正文版本',
        message: `确定删除第 ${current.chapterNo} 章 v${current.version} 的正文？删除后不可恢复。`,
        variant: 'danger'
      }))
    ) {
      return
    }
    // 删除当前版本前先丢掉这份未保存暂存，避免切走时的冲刷把刚删的版本又写回来
    pendingMapRef.current.delete(pendingKey)
    await removeDraft(current.id)
  }

  /* ------------------------------ 渲染 ------------------------------ */

  const streamRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (isStreamingHere) streamRef.current?.scrollTo({ top: streamRef.current.scrollHeight })
  }, [streamText, isStreamingHere])

  const providerHint = !hasProvider ? '尚未启用模型，请先到「模型」页配置' : undefined

  const actionsLeft =
    generating !== null ? (
      <>
        <span className="inline-flex items-center gap-2 text-xs text-ink-muted">
          <Spinner />
          {generating.chapterNo === currentChapterNo
            ? `正在${MODE_LABEL[generating.mode]}…`
            : `正在处理第 ${generating.chapterNo} 章…`}
        </span>
        <Button
          size="md"
          variant="ghost"
          className="hover:text-ink-danger"
          onClick={() => void abortGeneration()}
        >
          <IconStop />
          停止
        </Button>
      </>
    ) : (
      <>
        <Button
          size="md"
          variant="primary"
          disabled={!brief || !hasProvider}
          title={providerHint ?? (!brief ? '请先在「细纲」中填写本章细纲' : undefined)}
          onClick={() => void runMode('draft')}
        >
          生成本章
        </Button>
        <Button
          size="md"
          variant="secondary"
          disabled={!latestHasContent || !hasProvider}
          title={providerHint}
          onClick={() => void runMode('continue')}
        >
          续写
        </Button>
        <Button
          size="md"
          variant="secondary"
          disabled={(latest === null && brief === null) || !hasProvider}
          title={providerHint}
          onClick={() => void runMode('rewrite')}
        >
          重写
        </Button>
        <Button
          size="md"
          variant="ghost"
          disabled={!latestHasContent || !hasProvider}
          title={providerHint}
          onClick={() => void runMode('polish')}
        >
          润色
        </Button>
      </>
    )

  const actionsRight = (
    <>
      {versions.length > 1 && (
        <select
          value={current?.version ?? ''}
          onChange={(event) => setSelectedVersion(Number(event.target.value))}
          title="切换正文版本"
          className="h-8 rounded-control border border-ink-border bg-ink-surface px-2 text-xs text-ink-text outline-none focus:border-ink-primary"
        >
          {versions.map((item) => (
            <option key={item.id} value={item.version}>
              v{item.version} · {SOURCE_LABEL[item.source] ?? item.source}
            </option>
          ))}
        </select>
      )}
      {current && (
        <button
          type="button"
          onClick={() => void handleRemove()}
          disabled={loading}
          title="删除当前正文版本"
          className="transition-ink rounded-control px-1.5 py-1 text-xs text-ink-subtle hover:bg-ink-surface-2 hover:text-ink-danger"
        >
          删除本版
        </button>
      )}
      <span className="tabular-nums">{words.toLocaleString('en-US')} 字</span>
      {saving ? (
        <>
          <span className="text-ink-subtle">·</span>
          <span className="inline-flex items-center gap-1.5 text-ink-muted">
            <Spinner />
            保存中…
          </span>
        </>
      ) : dirty ? (
        <>
          <span className="text-ink-subtle">·</span>
          <span className="inline-flex items-center gap-1.5 text-ink-muted">
            未保存
            <button
              type="button"
              onClick={() => void saveNow()}
              className="font-medium text-ink-primary hover:underline"
            >
              保存
            </button>
          </span>
        </>
      ) : current ? (
        <>
          <span className="text-ink-subtle">·</span>
          <span className="inline-flex items-center gap-1 text-ink-success">
            <IconCheck className="h-3.5 w-3.5" />
            已保存
          </span>
        </>
      ) : null}
    </>
  )

  return (
    <>
      <div className={cn('absolute inset-0 min-h-0', active ? 'block' : 'hidden')}>
        <div className="mx-auto flex h-full w-full max-w-[760px] flex-col px-10 py-10">
          {isStreamingHere ? (
            <div
              ref={streamRef}
              className="reader-body min-h-0 flex-1 overflow-y-auto text-[16.5px] leading-[1.95] whitespace-pre-wrap text-ink-text"
            >
              {streamText || '等待模型返回…'}
              <span className="ml-0.5 inline-block h-[1.1em] w-[2px] animate-pulse bg-ink-primary align-middle" />
            </div>
          ) : (
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              spellCheck={false}
              placeholder="本章还没有正文。填好细纲后点左下「生成本章」，也可以直接在这里写。"
              className="reader-body min-h-0 w-full flex-1 resize-none overflow-y-auto border-0 bg-transparent p-0 text-[16.5px] leading-[1.95] text-ink-text outline-none placeholder:text-ink-subtle"
            />
          )}
        </div>
      </div>
      {active && slots.left ? createPortal(actionsLeft, slots.left) : null}
      {active && slots.right ? createPortal(actionsRight, slots.right) : null}
    </>
  )
}
