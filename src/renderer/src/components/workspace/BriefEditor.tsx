import type { BriefSaveInput, ChapterBrief } from '@shared/types'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { useAppStore } from '../../stores/appStore'
import { matchesShortcut } from '../../shortcuts'
import { Button, confirmDialog, cn, INPUT_CLASS, Labeled, Spinner, toast } from '../ui'
import { IconCheck } from './icons'
import type { FooterSlots } from './types'

interface BriefForm {
  title: string
  role: string
  purpose: string
  keyEvents: string
  characters: string
  sceneBeats: string
  suspenseHook: string
  userGuidance: string
  notes: string
}

const FIELD_KEYS: Array<keyof BriefForm> = [
  'title',
  'role',
  'purpose',
  'keyEvents',
  'characters',
  'sceneBeats',
  'suspenseHook',
  'userGuidance',
  'notes'
]

function emptyForm(): BriefForm {
  return {
    title: '',
    role: '',
    purpose: '',
    keyEvents: '',
    characters: '',
    sceneBeats: '',
    suspenseHook: '',
    userGuidance: '',
    notes: ''
  }
}

function toForm(brief: ChapterBrief): BriefForm {
  return {
    title: brief.title,
    role: brief.role,
    purpose: brief.purpose,
    keyEvents: brief.keyEvents,
    characters: brief.characters.join('、'),
    sceneBeats: brief.sceneBeats.join('\n'),
    suspenseHook: brief.suspenseHook,
    userGuidance: brief.userGuidance,
    notes: brief.notes
  }
}

function isBlankForm(form: BriefForm): boolean {
  return FIELD_KEYS.every((key) => !form[key].trim())
}

function sameForm(a: BriefForm, b: BriefForm): boolean {
  return FIELD_KEYS.every((key) => a[key] === b[key])
}

const splitList = (value: string): string[] =>
  value
    .split(/[,，、\n]/)
    .map((item) => item.trim())
    .filter(Boolean)

const parseBeats = (value: string): string[] =>
  value
    .split('\n')
    .map((beat) => beat.trim())
    .filter(Boolean)

/**
 * M17 细纲编辑区（章节点顶部「细纲 / 正文」两段式 Tab 的细纲一侧）。
 *
 * - 表单字段与既有细纲一一对应；
 * - 自动保存（停止输入 1.2s）+ Ctrl+S + 切章冲刷；
 * - 主操作（AI 补全细纲 / 保存细纲 / 删除细纲）通过 portal 交给工作区底部操作条。
 */
export default function BriefEditor({
  active,
  slots,
  newChapterSignal
}: {
  active: boolean
  slots: FooterSlots
  newChapterSignal: number
}) {
  const activeProjectId = useAppStore((s) => s.activeProjectId)
  const briefs = useAppStore((s) => s.briefs)
  const currentChapterNo = useAppStore((s) => s.currentChapterNo)
  const loading = useAppStore((s) => s.loading)
  const saveBrief = useAppStore((s) => s.saveBrief)
  const removeBrief = useAppStore((s) => s.removeBrief)
  const expandBrief = useAppStore((s) => s.expandBrief)

  const brief = briefs.find((item) => item.chapterNo === currentChapterNo) ?? null
  const syncKey = `${activeProjectId}:${currentChapterNo}`
  const syncRef = useRef<{ key: string; hadBrief: boolean }>({ key: '', hadBrief: false })

  const [form, setForm] = useState<BriefForm>(() => (brief ? toForm(brief) : emptyForm()))
  const [saving, setSaving] = useState(false)
  const [expanding, setExpanding] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)

  // 切章时用已保存值重置表单；同章内仅当「向导/别处刚补出细纲且表单为空」时回填
  useEffect(() => {
    const saved = brief ? toForm(brief) : emptyForm()
    if (syncRef.current.key !== syncKey) {
      syncRef.current = { key: syncKey, hadBrief: brief !== null }
      setForm(saved)
      return
    }
    if (brief && !syncRef.current.hadBrief) {
      syncRef.current.hadBrief = true
      setForm((prev) => (isBlankForm(prev) ? saved : prev))
    }
  }, [syncKey, brief])

  const hydrated = syncRef.current.key === syncKey
  const savedForm = brief ? toForm(brief) : emptyForm()
  const dirty = hydrated && !sameForm(form, savedForm)
  const filled = FIELD_KEYS.filter((key) => form[key].trim().length > 0).length

  const buildPayload = useCallback((): BriefSaveInput | null => {
    if (activeProjectId === null) return null
    return {
      id: brief?.id,
      projectId: activeProjectId,
      chapterNo: currentChapterNo,
      title: form.title,
      role: form.role,
      purpose: form.purpose,
      keyEvents: form.keyEvents,
      characters: splitList(form.characters),
      sceneBeats: parseBeats(form.sceneBeats),
      suspenseHook: form.suspenseHook,
      userGuidance: form.userGuidance,
      notes: form.notes
    }
  }, [activeProjectId, brief?.id, currentChapterNo, form])

  const saveNow = useCallback(async (): Promise<void> => {
    if (!dirty) return
    if (!brief && isBlankForm(form)) return
    const payload = buildPayload()
    if (!payload) return
    setSaving(true)
    try {
      await saveBrief(payload)
    } finally {
      setSaving(false)
    }
  }, [brief, buildPayload, dirty, form, saveBrief])

  const saveNowRef = useRef(saveNow)
  saveNowRef.current = saveNow

  // 自动保存：停止输入 1.2 秒后落库
  useEffect(() => {
    if (!dirty) return
    if (!brief && isBlankForm(form)) return
    const timer = window.setTimeout(() => {
      void saveNowRef.current()
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [brief, dirty, form])

  // 切章 / 卸载时冲刷未保存的细纲（按「项目:章」记录最后一份 payload）
  const pendingMapRef = useRef<Map<string, BriefSaveInput>>(new Map())
  const pendingKey = `${syncKey}`
  if (hydrated && dirty && activeProjectId !== null && (brief !== null || !isBlankForm(form))) {
    const payload = buildPayload()
    if (payload) pendingMapRef.current.set(pendingKey, payload)
    else pendingMapRef.current.delete(pendingKey)
  } else {
    pendingMapRef.current.delete(pendingKey)
  }

  useEffect(() => {
    return () => {
      const payload = pendingMapRef.current.get(pendingKey)
      if (!payload) return
      pendingMapRef.current.delete(pendingKey)
      void window.inkwell.brief.save(payload).catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : String(error))
      })
    }
  }, [pendingKey])

  // Ctrl+S 立即保存（仅当前激活的编辑器响应）
  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (matchesShortcut(event, 'Ctrl+S')) {
        event.preventDefault()
        void saveNowRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active])

  // 新建章后把焦点放到「章节标题」
  useEffect(() => {
    if (newChapterSignal > 0) titleRef.current?.focus()
  }, [newChapterSignal])

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault()
    void saveNow()
  }

  /** AI 补全：把建议填回表单，由用户确认后随自动保存落库 */
  const handleExpand = async (): Promise<void> => {
    if (activeProjectId === null) return
    setExpanding(true)
    try {
      const suggestion = await expandBrief({
        projectId: activeProjectId,
        chapterNo: currentChapterNo,
        current: {
          title: form.title,
          purpose: form.purpose,
          keyEvents: form.keyEvents,
          characters: splitList(form.characters),
          sceneBeats: parseBeats(form.sceneBeats),
          suspenseHook: form.suspenseHook
        }
      })
      if (!suggestion) return
      setForm((prev) => ({
        ...prev,
        title: suggestion.title || prev.title,
        purpose: suggestion.purpose || prev.purpose,
        keyEvents: suggestion.keyEvents || prev.keyEvents,
        characters: suggestion.characters.length ? suggestion.characters.join('、') : prev.characters,
        sceneBeats: suggestion.sceneBeats.length ? suggestion.sceneBeats.join('\n') : prev.sceneBeats,
        suspenseHook: suggestion.suspenseHook || prev.suspenseHook
      }))
    } finally {
      setExpanding(false)
    }
  }

  const handleDelete = async (): Promise<void> => {
    if (!brief) return
    if (
      !(await confirmDialog({
        title: '删除细纲',
        message: `确定删除第 ${brief.chapterNo} 章的细纲？该章正文会一并删除，且不可恢复。`,
        variant: 'danger'
      }))
    ) {
      return
    }
    await removeBrief(brief.id)
    syncRef.current.hadBrief = false
    setForm(emptyForm())
  }

  const setField = (key: keyof BriefForm, value: string): void => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const actionsLeft = (
    <>
      <Button
        size="md"
        variant="primary"
        loading={expanding}
        disabled={expanding || loading || activeProjectId === null}
        onClick={() => void handleExpand()}
      >
        AI 补全细纲
      </Button>
      <Button size="md" variant="secondary" loading={saving} disabled={!dirty || saving || loading} onClick={() => void saveNow()}>
        保存细纲
      </Button>
      {brief && (
        <Button
          size="md"
          variant="ghost"
          className="hover:text-ink-danger"
          disabled={loading}
          onClick={() => void handleDelete()}
        >
          删除细纲
        </Button>
      )}
    </>
  )

  const actionsRight = (
    <>
      <span className="tabular-nums">
        已填 {filled} / {FIELD_KEYS.length} 项
      </span>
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
            <button type="button" onClick={() => void saveNow()} className="font-medium text-ink-primary hover:underline">
              保存
            </button>
          </span>
        </>
      ) : brief ? (
        <>
          <span className="text-ink-subtle">·</span>
          <span className="inline-flex items-center gap-1 text-ink-success">
            <IconCheck className="h-3.5 w-3.5" />
            已保存
          </span>
        </>
      ) : (
        <>
          <span className="text-ink-subtle">·</span>
          <span className="text-ink-subtle">未填写</span>
        </>
      )}
    </>
  )

  return (
    <>
      <div className={cn('absolute inset-0 min-h-0 overflow-y-auto', active ? 'block' : 'hidden')}>
        <form
          onSubmit={handleSubmit}
          className="mx-auto grid w-full max-w-[820px] grid-cols-1 gap-3.5 px-8 py-6 md:grid-cols-2"
        >
          <Labeled label="章节标题">
            <input
              ref={titleRef}
              value={form.title}
              onChange={(event) => setField('title', event.target.value)}
              placeholder="例如：旧怨"
              className={INPUT_CLASS}
            />
          </Labeled>
          <Labeled label="节奏定位" hint="起承转合">
            <input
              value={form.role}
              onChange={(event) => setField('role', event.target.value)}
              placeholder="承 · 冲突初现"
              className={INPUT_CLASS}
            />
          </Labeled>
          <Labeled label="出场角色" hint="用「、」或逗号分隔">
            <input
              value={form.characters}
              onChange={(event) => setField('characters', event.target.value)}
              placeholder="林川、黑衣人"
              className={INPUT_CLASS}
            />
          </Labeled>
          <Labeled label="悬念钩子">
            <input
              value={form.suspenseHook}
              onChange={(event) => setField('suspenseHook', event.target.value)}
              placeholder="本章结尾留下的钩子"
              className={INPUT_CLASS}
            />
          </Labeled>
          <div className="md:col-span-2">
            <Labeled label="本章目的">
              <textarea
                rows={2}
                value={form.purpose}
                onChange={(event) => setField('purpose', event.target.value)}
                className={`${INPUT_CLASS} resize-none`}
              />
            </Labeled>
          </div>
          <div className="md:col-span-2">
            <Labeled label="关键事件">
              <textarea
                rows={3}
                value={form.keyEvents}
                onChange={(event) => setField('keyEvents', event.target.value)}
                className={`${INPUT_CLASS} resize-none`}
              />
            </Labeled>
          </div>
          <div className="md:col-span-2">
            <Labeled label="场景节拍" hint="每行一个节拍">
              <textarea
                rows={3}
                value={form.sceneBeats}
                onChange={(event) => setField('sceneBeats', event.target.value)}
                className={`${INPUT_CLASS} resize-none`}
              />
            </Labeled>
          </div>
          <Labeled label="额外要求">
            <textarea
              rows={2}
              value={form.userGuidance}
              onChange={(event) => setField('userGuidance', event.target.value)}
              className={`${INPUT_CLASS} resize-none`}
            />
          </Labeled>
          <Labeled label="备注">
            <textarea
              rows={2}
              value={form.notes}
              onChange={(event) => setField('notes', event.target.value)}
              className={`${INPUT_CLASS} resize-none`}
            />
          </Labeled>
        </form>
      </div>
      {active && slots.left ? createPortal(actionsLeft, slots.left) : null}
      {active && slots.right ? createPortal(actionsRight, slots.right) : null}
    </>
  )
}
