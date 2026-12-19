import { useState } from 'react'
import { useAppStore } from '../../stores/appStore'
import { Button, Spinner } from '../ui'
import { IconPause, IconSkip, IconStop } from './icons'

const RESUME_STATUSES = new Set(['paused', 'interrupted', 'failed'])

/**
 * M17 连写状态条（取代底部操作条）：
 *   - 运行中：当前章 / 总章数、进度条、暂停 / 跳过 / 停止、Steer 输入；
 *   - 逐章验收：通过并继续 / 重写本章 / 停止。
 */
export function PipelineFooter() {
  const pipeline = useAppStore((s) => s.pipeline)
  const pausePipeline = useAppStore((s) => s.pausePipeline)
  const abortPipeline = useAppStore((s) => s.abortPipeline)
  const skipPipeline = useAppStore((s) => s.skipPipeline)
  const acceptPipeline = useAppStore((s) => s.acceptPipeline)
  const rejectPipeline = useAppStore((s) => s.rejectPipeline)
  const steerPipeline = useAppStore((s) => s.steerPipeline)

  const [steer, setSteer] = useState('')

  if (!pipeline) return null
  const run = pipeline.run
  const awaiting = run?.status === 'awaiting_accept'
  const total = run ? Math.max(1, run.toCh - run.fromCh + 1) : 0
  const currentIndex = run ? Math.min(Math.max(1, run.cursor - run.fromCh), total) : 0
  const done = run ? Math.min(Math.max(0, run.cursor - run.fromCh), total) : 0
  const percent = total > 0 ? Math.round((done / total) * 100) : 0

  const sendSteer = (): void => {
    const text = steer.trim()
    if (!text) return
    void steerPipeline(text)
    setSteer('')
  }

  if (awaiting) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="inline-flex shrink-0 items-center gap-2 text-[13px] font-medium text-ink-text">
          <span className="h-1.5 w-1.5 rounded-full bg-ink-primary" aria-hidden="true" />
          {pipeline.message}
        </span>
        <Button size="sm" variant="primary" onClick={() => void acceptPipeline()}>
          通过，继续
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void rejectPipeline()}>
          重写本章
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto hover:text-ink-danger" onClick={() => void abortPipeline()}>
          <IconStop className="h-3.5 w-3.5" />
          停止
        </Button>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span className="inline-flex shrink-0 items-center gap-2 text-[13px] font-medium text-ink-text" title={pipeline.message}>
        <Spinner className="text-ink-primary" />
        连写中{run ? ` · 第 ${currentIndex} / ${total} 章` : ''}
      </span>
      {run && (
        <span className="hidden h-1.5 w-36 overflow-hidden rounded-full bg-ink-surface-3 sm:block" aria-hidden="true">
          <span
            className="transition-ink block h-full rounded-full bg-ink-primary"
            style={{ width: `${percent}%` }}
          />
        </span>
      )}
      <span className="hidden min-w-0 flex-1 truncate text-xs text-ink-muted lg:inline">{pipeline.message}</span>
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <Button size="sm" variant="secondary" onClick={() => void pausePipeline()}>
          <IconPause className="h-3.5 w-3.5" />
          暂停
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void skipPipeline()}>
          <IconSkip className="h-3.5 w-3.5" />
          跳过
        </Button>
        <Button size="sm" variant="ghost" className="hover:text-ink-danger" onClick={() => void abortPipeline()}>
          <IconStop className="h-3.5 w-3.5" />
          停止
        </Button>
        <input
          value={steer}
          onChange={(event) => setSteer(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              sendSteer()
            }
          }}
          placeholder="给后续章节的额外要求（Steer）…"
          className="h-8 w-52 rounded-control border border-ink-border bg-ink-surface px-2.5 text-xs text-ink-text outline-none placeholder:text-ink-subtle focus:border-ink-primary focus:ring-2 focus:ring-ink-primary/15"
        />
        <Button size="sm" variant="primary" disabled={!steer.trim()} onClick={sendSteer}>
          发送
        </Button>
      </div>
    </div>
  )
}

/**
 * M17 断点续跑条：连写中断 / 暂停 / 失败后（或重启应用后），
 * 底部条提示「继续连写 / 放弃」，直到用户二选一。
 */
export function PipelineResumeBar() {
  const lastRun = useAppStore((s) => s.lastRun)
  const resumePipeline = useAppStore((s) => s.resumePipeline)
  const discardPipelineRun = useAppStore((s) => s.discardPipelineRun)
  const pipeline = useAppStore((s) => s.pipeline)

  if (pipeline || !lastRun || !RESUME_STATUSES.has(lastRun.status)) return null

  const total = Math.max(1, lastRun.toCh - lastRun.fromCh + 1)
  const done = Math.min(Math.max(0, lastRun.cursor - lastRun.fromCh), total)
  const currentChapter = Math.min(Math.max(lastRun.fromCh, lastRun.cursor), lastRun.toCh)

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <span className="inline-flex shrink-0 items-center gap-2 text-[13px] font-medium text-ink-text">
        <span className="h-1.5 w-1.5 rounded-full bg-ink-warning" aria-hidden="true" />
        有未完成的连写
      </span>
      <span className="truncate text-xs text-ink-muted">
        断点：第 {currentChapter} 章 · 已完成 {done} / {total} 章
      </span>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => void discardPipelineRun()}>
          放弃
        </Button>
        <Button size="sm" variant="primary" onClick={() => void resumePipeline()}>
          继续连写
        </Button>
      </div>
    </div>
  )
}
