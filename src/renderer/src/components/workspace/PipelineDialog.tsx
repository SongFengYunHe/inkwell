import { useState, type FormEvent } from 'react'
import { useAppStore } from '../../stores/appStore'
import { Button, INPUT_CLASS, Labeled, Modal } from '../ui'

function clampChapter(value: number, max: number): number {
  if (!Number.isFinite(value)) return 1
  return Math.min(Math.max(1, Math.round(value)), Math.max(1, max))
}

/**
 * M17 连写弹窗：设定起始章 / 结束章 / 是否逐章验收后启动，
 * 启动后由底部操作条变为连写状态条接管（进度 / 暂停 / 跳过 / 停止 / Steer）。
 */
export default function PipelineDialog({
  defaultFrom,
  totalChapters,
  onClose
}: {
  defaultFrom: number
  totalChapters: number
  onClose: () => void
}) {
  const briefs = useAppStore((s) => s.briefs)
  const startPipeline = useAppStore((s) => s.startPipeline)

  const maxChapter = Math.max(1, totalChapters)
  const [fromInput, setFromInput] = useState(String(clampChapter(defaultFrom, maxChapter)))
  const [toInput, setToInput] = useState(String(maxChapter))
  const [requireAccept, setRequireAccept] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const from = clampChapter(Number(fromInput), maxChapter)
  const to = clampChapter(Number(toInput), maxChapter)
  const valid = from <= to
  const rangeTotal = valid ? to - from + 1 : 0
  const briefedInRange = valid ? briefs.filter((item) => item.chapterNo >= from && item.chapterNo <= to).length : 0
  const missing = rangeTotal - briefedInRange
  const canStart = valid && briefedInRange > 0 && !submitting

  const submit = async (): Promise<void> => {
    if (!canStart) return
    setSubmitting(true)
    try {
      await startPipeline({ fromCh: from, toCh: to, requireAccept })
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = (event: FormEvent): void => {
    event.preventDefault()
    void submit()
  }

  return (
    <Modal
      title="连写"
      description="按细纲逐章生成：装配 → 起草 → 记忆；可随时暂停、跳过或注入要求（Steer）。"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" loading={submitting} disabled={!canStart} onClick={() => void submit()}>
            开始连写
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Labeled label="起始章">
            <input
              type="number"
              min={1}
              max={maxChapter}
              value={fromInput}
              onChange={(event) => setFromInput(event.target.value)}
              className={INPUT_CLASS}
            />
          </Labeled>
          <Labeled label="结束章">
            <input
              type="number"
              min={1}
              max={maxChapter}
              value={toInput}
              onChange={(event) => setToInput(event.target.value)}
              className={INPUT_CLASS}
            />
          </Labeled>
        </div>

        <label className="flex items-start gap-2.5 rounded-card border border-ink-border bg-ink-surface-2 p-3 text-xs leading-5 text-ink-muted">
          <input
            type="checkbox"
            checked={requireAccept}
            onChange={(event) => setRequireAccept(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-ink-primary"
          />
          <span>
            <span className="font-medium text-ink-text">逐章验收</span>
            <br />
            每章写完后暂停，由你决定「通过，继续」或「重写本章」。
          </span>
        </label>

        {valid ? (
          <p className="text-xs leading-5 text-ink-muted">
            将连写第 {from}–{to} 章（共 {rangeTotal} 章），范围内已有细纲 {briefedInRange} 章。
            {missing > 0 && briefedInRange > 0 && (
              <span className="text-ink-warning"> 有 {missing} 章缺少细纲，连写会在缺细纲处停下。</span>
            )}
            {briefedInRange === 0 && <span className="text-ink-warning"> 范围内还没有细纲，请先补齐。</span>}
          </p>
        ) : (
          <p className="text-xs text-ink-danger">起始章不能大于结束章。</p>
        )}
      </form>
    </Modal>
  )
}
