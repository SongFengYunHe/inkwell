import type { Project, Volume } from '@shared/types'
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SVGProps
} from 'react'
import { useAppStore } from '../../stores/appStore'
import { useVirtualList } from '../../virtual'
import { cn, confirmDialog, IconButton, toast } from '../ui'
import {
  IconChevronDown,
  IconChevronRight,
  IconMore,
  IconOutline,
  IconPlus,
  IconTruth,
  IconUser,
  IconVolumes
} from './icons'
import { DOC_KEYS, type DocKey } from './types'

const ROW_HEIGHT = 34
const VIRTUAL_THRESHOLD = 200
const OVERSCAN = 6

const CN_NUM = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']

/** 1–99 转中文数字（第一卷 / 第十二卷），超出范围回落阿拉伯数字 */
function chineseNumber(value: number): string {
  if (!Number.isInteger(value) || value <= 0) return String(value)
  if (value < 10) return CN_NUM[value] ?? String(value)
  if (value < 20) return `十${value === 10 ? '' : (CN_NUM[value - 10] ?? '')}`
  if (value < 100) {
    const tens = Math.floor(value / 10)
    const ones = value % 10
    return `${CN_NUM[tens] ?? ''}十${ones ? (CN_NUM[ones] ?? '') : ''}`
  }
  return String(value)
}

function volumeLabel(idx: number, title: string): string {
  const base = `第${chineseNumber(idx)}卷`
  return title.trim() ? `${base} · ${title.trim()}` : base
}

const DOC_META: Record<DocKey, { label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }> = {
  outline: { label: '设定与大纲', Icon: IconOutline },
  volumes: { label: '分卷管理', Icon: IconVolumes },
  characters: { label: '人物卡', Icon: IconUser },
  truth: { label: '真相文件', Icon: IconTruth }
}

type Row = { kind: 'volume'; idx: number; title: string; count: number } | { kind: 'chapter'; chapterNo: number }

interface MenuItem {
  label: string
  danger?: boolean
  onSelect: () => void
}

interface MenuState {
  x: number
  y: number
  items: MenuItem[]
}

export interface BinderProps {
  project: Project
  docKey: DocKey | null
  collapsed: boolean
  width: number
  onSelectChapter: (chapterNo: number) => void
  onSelectDoc: (key: DocKey) => void
  onNewChapter: () => void
  onPipelineFrom: (chapterNo: number) => void
  onToggleCollapse: () => void
}

/**
 * M17 左侧 Binder（传统写作软件式目录树）：
 *   - 「书稿」区：卷 → 章（章状态点 / 字数 / 右键菜单 / F2 重命名 / Delete 删除）；
 *   - 「资料」区：设定与大纲 / 分卷管理 / 人物卡 / 真相文件；
 *   - 宽度与折叠由 Workspace 控制并记忆到 ui_pref。
 */
export default function Binder({
  project,
  docKey,
  collapsed,
  width,
  onSelectChapter,
  onSelectDoc,
  onNewChapter,
  onPipelineFrom,
  onToggleCollapse
}: BinderProps) {
  const briefs = useAppStore((s) => s.briefs)
  const drafts = useAppStore((s) => s.drafts)
  const currentChapterNo = useAppStore((s) => s.currentChapterNo)
  const saveBrief = useAppStore((s) => s.saveBrief)
  const removeChapter = useAppStore((s) => s.removeChapter)

  const projectId = project.id

  /* ------------------------------ 派生数据 ------------------------------ */

  const briefMap = useMemo(() => new Map(briefs.map((item) => [item.chapterNo, item])), [briefs])

  const statusMap = useMemo(() => {
    const map = new Map<number, 'none' | 'brief' | 'written'>()
    for (const item of drafts) if (item.wordCount > 0) map.set(item.chapterNo, 'written')
    for (const item of briefs) if (!map.has(item.chapterNo)) map.set(item.chapterNo, 'brief')
    return map
  }, [briefs, drafts])

  const wordMap = useMemo(() => {
    const latest = new Map<number, { version: number; wordCount: number }>()
    for (const item of drafts) {
      const current = latest.get(item.chapterNo)
      if (!current || item.version > current.version) {
        latest.set(item.chapterNo, { version: item.version, wordCount: item.wordCount })
      }
    }
    return new Map([...latest.entries()].map(([chapterNo, value]) => [chapterNo, value.wordCount]))
  }, [drafts])

  const chapterNos = useMemo(() => {
    const set = new Set<number>()
    briefs.forEach((item) => set.add(item.chapterNo))
    drafts.forEach((item) => set.add(item.chapterNo))
    if (currentChapterNo >= 1) set.add(currentChapterNo)
    return [...set].sort((a, b) => a - b)
  }, [briefs, drafts, currentChapterNo])

  const writtenCount = useMemo(() => [...statusMap.values()].filter((status) => status === 'written').length, [statusMap])

  /* ------------------------------ 分卷 ------------------------------ */

  const [volumes, setVolumes] = useState<Volume[]>([])
  const [collapsedVols, setCollapsedVols] = useState<Record<number, boolean>>({})

  const refreshVolumes = useCallback(async () => {
    try {
      setVolumes(await window.inkwell.volume.list(projectId))
    } catch {
      /* 分卷读取失败不阻塞目录树：回落到平铺章节 */
    }
  }, [projectId])

  useEffect(() => {
    void refreshVolumes()
  }, [refreshVolumes, briefs.length])

  const rows = useMemo<Row[]>(() => {
    if (volumes.length === 0) return chapterNos.map((chapterNo) => ({ kind: 'chapter', chapterNo }))
    const sortedVols = [...volumes].sort((a, b) => a.idx - b.idx)
    const idxSet = new Set(sortedVols.map((item) => item.idx))
    const assigned = new Map<number, number[]>()

    for (const chapterNo of chapterNos) {
      let idx = briefMap.get(chapterNo)?.volumeIdx
      if (idx === undefined || !idxSet.has(idx)) {
        const covering = sortedVols.find(
          (item) => item.fromChapter > 0 && chapterNo >= item.fromChapter && chapterNo <= item.toChapter
        )
        if (covering) idx = covering.idx
        else {
          const before = sortedVols.filter((item) => item.fromChapter > 0 && item.fromChapter <= chapterNo)
          idx =
            before.length > 0
              ? before[before.length - 1].idx
              : (sortedVols.find((item) => item.fromChapter === 0)?.idx ??
                sortedVols[sortedVols.length - 1]?.idx ??
                sortedVols[0].idx)
        }
      }
      const list = assigned.get(idx) ?? []
      list.push(chapterNo)
      assigned.set(idx, list)
    }

    const out: Row[] = []
    for (const volume of sortedVols) {
      const chapters = assigned.get(volume.idx) ?? []
      out.push({ kind: 'volume', idx: volume.idx, title: volume.title, count: chapters.length })
      if (!collapsedVols[volume.idx]) {
        for (const chapterNo of chapters) out.push({ kind: 'chapter', chapterNo })
      }
    }
    return out
  }, [volumes, chapterNos, briefMap, collapsedVols])

  /* ------------------------------ 菜单 / 重命名 ------------------------------ */

  const [menu, setMenu] = useState<MenuState | null>(null)
  const [renaming, setRenaming] = useState<{ chapterNo: number; value: string } | null>(null)
  const renamingRef = useRef<{ chapterNo: number; value: string } | null>(null)

  const openMenuAt = useCallback((x: number, y: number, items: MenuItem[]) => {
    setMenu({
      x: Math.max(8, Math.min(x, window.innerWidth - 196)),
      y: Math.max(8, Math.min(y, window.innerHeight - 168)),
      items
    })
  }, [])

  const startRename = useCallback(
    (chapterNo: number) => {
      const next = { chapterNo, value: briefMap.get(chapterNo)?.title ?? '' }
      renamingRef.current = next
      setRenaming(next)
      setMenu(null)
    },
    [briefMap]
  )

  const cancelRename = useCallback(() => {
    renamingRef.current = null
    setRenaming(null)
  }, [])

  const commitRename = useCallback(async () => {
    const current = renamingRef.current
    if (!current) return
    renamingRef.current = null
    setRenaming(null)
    const brief = briefMap.get(current.chapterNo)
    const next = current.value.trim()
    if (next === (brief?.title ?? '')) return
    await saveBrief({ id: brief?.id, projectId, chapterNo: current.chapterNo, title: next })
  }, [briefMap, projectId, saveBrief])

  const handleDelete = useCallback(
    async (chapterNo: number) => {
      setMenu(null)
      const brief = briefMap.get(chapterNo)
      const draftCount = drafts.filter((item) => item.chapterNo === chapterNo).length
      if (brief || draftCount > 0) {
        const message =
          draftCount > 0
            ? `确定删除第 ${chapterNo} 章？该章的细纲与正文（${draftCount} 个版本）会一并删除，且不可恢复。`
            : `确定删除第 ${chapterNo} 章的细纲？删除后不可恢复。`
        if (!(await confirmDialog({ title: '删除章节', message, variant: 'danger' }))) return
      }
      await removeChapter(chapterNo)
    },
    [briefMap, drafts, removeChapter]
  )

  const chapterMenuItems = useCallback(
    (chapterNo: number): MenuItem[] => [
      { label: '重命名', onSelect: () => startRename(chapterNo) },
      {
        label: '从此章开始连写',
        onSelect: () => {
          setMenu(null)
          onPipelineFrom(chapterNo)
        }
      },
      {
        label: '删除章节',
        danger: true,
        onSelect: () => void handleDelete(chapterNo)
      }
    ],
    [startRename, onPipelineFrom, handleDelete]
  )

  const handleNewVolume = useCallback(async () => {
    setMenu(null)
    const nextIdx = volumes.reduce((max, item) => Math.max(max, item.idx), 0) + 1
    try {
      const next = await window.inkwell.volume.save({ projectId, idx: nextIdx, title: '', synopsis: '' })
      setVolumes(next)
      toast.success(`已新建第${chineseNumber(nextIdx)}卷，可在「分卷管理」里填写卷名与梗概`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }, [projectId, volumes])

  /* ------------------------------ 虚拟滚动 ------------------------------ */

  const { scrollRef, onScroll, virtual, range, totalHeight } = useVirtualList({
    count: rows.length,
    rowHeight: ROW_HEIGHT,
    overscan: OVERSCAN,
    threshold: VIRTUAL_THRESHOLD
  })

  const moveChapterFocus = (event: ReactKeyboardEvent<HTMLButtonElement>, direction: 1 | -1): void => {
    const items = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-binder-chapter]'))
    const index = items.indexOf(event.currentTarget)
    if (index < 0) return
    items[index + direction]?.focus()
  }

  const renderRow = (row: Row): ReactNode => {
    if (row.kind === 'volume') {
      const collapsedVol = Boolean(collapsedVols[row.idx])
      return (
        <button
          type="button"
          onClick={() => setCollapsedVols((prev) => ({ ...prev, [row.idx]: !prev[row.idx] }))}
          className="transition-ink flex h-[34px] w-full items-center gap-1.5 rounded-control px-2 text-left text-xs font-semibold text-ink-text hover:bg-ink-surface-3/60"
        >
          {collapsedVol ? (
            <IconChevronRight className="h-3.5 w-3.5 text-ink-subtle" />
          ) : (
            <IconChevronDown className="h-3.5 w-3.5 text-ink-subtle" />
          )}
          <span className="truncate">{volumeLabel(row.idx, row.title)}</span>
          <span className="ml-auto shrink-0 text-[11px] font-normal tabular-nums text-ink-subtle">{row.count} 章</span>
        </button>
      )
    }

    const chapterNo = row.chapterNo
    if (renaming?.chapterNo === chapterNo) {
      return (
        <div className="flex h-[34px] items-center pr-1 pl-6">
          <input
            autoFocus
            value={renaming.value}
            onChange={(event) => {
              const next = { chapterNo, value: event.target.value }
              renamingRef.current = next
              setRenaming(next)
            }}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={() => void commitRename()}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void commitRename()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                cancelRename()
              }
            }}
            placeholder="章节标题"
            className="h-7 w-full rounded-control border border-ink-primary bg-ink-surface px-2 text-[13px] text-ink-text ring-2 ring-ink-primary/15 outline-none"
          />
        </div>
      )
    }

    const status = statusMap.get(chapterNo) ?? 'none'
    const title = briefMap.get(chapterNo)?.title || '（未命名）'
    const words = wordMap.get(chapterNo) ?? 0
    const active = docKey === null && chapterNo === currentChapterNo

    return (
      <div className="group relative flex h-[34px] items-center">
        <button
          type="button"
          data-binder-chapter={chapterNo}
          onClick={() => onSelectChapter(chapterNo)}
          onContextMenu={(event) => {
            event.preventDefault()
            openMenuAt(event.clientX, event.clientY, chapterMenuItems(chapterNo))
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              moveChapterFocus(event, event.key === 'ArrowDown' ? 1 : -1)
            } else if (event.key === 'Enter') {
              event.preventDefault()
              onSelectChapter(chapterNo)
            } else if (event.key === 'F2') {
              event.preventDefault()
              startRename(chapterNo)
            } else if (event.key === 'Delete') {
              event.preventDefault()
              void handleDelete(chapterNo)
            }
          }}
          title={title}
          className={cn(
            'transition-ink relative flex h-full min-w-0 flex-1 items-center gap-2 rounded-control pr-8 pl-7 text-left text-[13px] focus-visible:ring-2 focus-visible:ring-ink-primary/40 focus-visible:outline-none',
            active
              ? 'bg-ink-primary-soft font-medium text-ink-text'
              : 'text-ink-muted hover:bg-ink-surface-3/60 hover:text-ink-text'
          )}
        >
          {active && (
            <span className="absolute top-1/2 left-2 h-3.5 w-[3px] -translate-y-1/2 rounded-full bg-ink-primary" aria-hidden="true" />
          )}
          <span
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              status === 'written' ? 'bg-ink-success' : status === 'brief' ? 'bg-ink-primary/60' : 'bg-ink-border-strong'
            )}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1 truncate">
            第 {chapterNo} 章 {title}
          </span>
          {words > 0 && (
            <span className="shrink-0 text-[11px] tabular-nums text-ink-subtle">{words.toLocaleString('en-US')}</span>
          )}
        </button>
        <button
          type="button"
          aria-label={`第 ${chapterNo} 章更多操作`}
          title="更多操作"
          onClick={(event) => {
            event.stopPropagation()
            const rect = event.currentTarget.getBoundingClientRect()
            openMenuAt(rect.right - 180, rect.bottom + 2, chapterMenuItems(chapterNo))
          }}
          className="transition-ink absolute right-1 hidden h-6 w-6 items-center justify-center rounded-md text-ink-subtle hover:bg-ink-surface-3 hover:text-ink-text group-hover:inline-flex focus-visible:inline-flex"
        >
          <IconMore className="h-3.5 w-3.5" />
        </button>
      </div>
    )
  }

  /* ------------------------------ 折叠态 ------------------------------ */

  if (collapsed) {
    return (
      <aside
        style={{ width: 38 }}
        className="flex min-h-0 shrink-0 flex-col items-center gap-1 border-r border-ink-border bg-ink-surface-2 py-2"
      >
        <IconButton label="展开目录" onClick={onToggleCollapse}>
          <IconChevronRight />
        </IconButton>
      </aside>
    )
  }

  return (
    <aside
      style={{ width }}
      className="relative flex min-h-0 shrink-0 flex-col border-r border-ink-border bg-ink-surface-2"
    >
      {/* 书稿 */}
      <div className="flex shrink-0 items-center justify-between px-2 pt-2.5 pb-1">
        <span className="pl-1.5 text-[11px] font-semibold tracking-[0.08em] text-ink-subtle uppercase">书稿</span>
        <IconButton
          label="新建章节或分卷"
          className="h-6 w-6"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect()
            openMenuAt(rect.right - 180, rect.bottom + 4, [
              { label: '新建章节', onSelect: () => { setMenu(null); onNewChapter() } },
              { label: '新建卷', onSelect: () => void handleNewVolume() }
            ])
          }}
        >
          <IconPlus className="h-3.5 w-3.5" />
        </IconButton>
      </div>

      <div ref={scrollRef} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {rows.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs leading-5 text-ink-subtle">
            还没有章节
            <br />
            点右上角 ＋ 新建
          </p>
        ) : virtual ? (
          <div style={{ height: totalHeight, position: 'relative' }}>
            {rows.slice(range.start, range.end).map((row, index) => (
              <div
                key={row.kind === 'volume' ? `v-${row.idx}` : `c-${row.chapterNo}`}
                style={{ position: 'absolute', top: (range.start + index) * ROW_HEIGHT, left: 0, right: 0 }}
              >
                {renderRow(row)}
              </div>
            ))}
          </div>
        ) : (
          rows.map((row) => (
            <div key={row.kind === 'volume' ? `v-${row.idx}` : `c-${row.chapterNo}`}>{renderRow(row)}</div>
          ))
        )}
      </div>

      {/* 资料 */}
      <div className="shrink-0 border-t border-ink-border px-2 py-2">
        <div className="px-1.5 pb-1 text-[11px] font-semibold tracking-[0.08em] text-ink-subtle uppercase">资料</div>
        {DOC_KEYS.map((key) => {
          const item = DOC_META[key]
          const active = docKey === key
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectDoc(key)}
              className={cn(
                'transition-ink flex h-9 w-full items-center gap-2 rounded-control px-2.5 text-left text-[13px] focus-visible:ring-2 focus-visible:ring-ink-primary/40 focus-visible:outline-none',
                active
                  ? 'bg-ink-primary-soft font-medium text-ink-text'
                  : 'text-ink-muted hover:bg-ink-surface-3/60 hover:text-ink-text'
              )}
            >
              <item.Icon className={cn('h-[15px] w-[15px] shrink-0', active ? 'text-ink-primary' : 'text-ink-subtle')} />
              {item.label}
            </button>
          )
        })}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-ink-border px-2.5 py-1.5">
        <span className="text-[11px] tabular-nums text-ink-subtle">
          共 {chapterNos.length} 章 · 已写 {writtenCount}
        </span>
        <IconButton label="收起目录" className="h-7 w-7" onClick={onToggleCollapse}>
          <IconChevronRight className="rotate-180" />
        </IconButton>
      </div>

      {/* 上下文菜单 / 新建菜单（fixed 定位避免被滚动容器裁剪） */}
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
            className="animate-fade-in fixed z-50 w-[176px] rounded-card border border-ink-border bg-ink-surface p-1 shadow-overlay"
          >
            {menu.items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={item.onSelect}
                className={cn(
                  'transition-ink flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs',
                  item.danger ? 'text-ink-danger hover:bg-ink-danger-soft' : 'text-ink-text hover:bg-ink-surface-2'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </>
      )}
    </aside>
  )
}
