import type { ExportFormat } from '@shared/types'
import { useState } from 'react'
import { useAppStore } from '../stores/appStore'
import { Button, Modal } from './ui'

const FORMATS: Array<{ key: ExportFormat; label: string; hint: string }> = [
  { key: 'txt', label: 'TXT', hint: '纯文本，兼容一切阅读器' },
  { key: 'md', label: 'Markdown', hint: '带目录，方便二次排版' },
  { key: 'docx', label: 'DOCX', hint: 'Word 可直接打开' },
  { key: 'epub', label: 'EPUB', hint: '电子书，含目录与分章' }
]

/** 导出成书对话框：TXT / MD / DOCX / EPUB（计划书 §10 M4） */
export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const drafts = useAppStore((s) => s.drafts)
  const loading = useAppStore((s) => s.loading)
  const exportResult = useAppStore((s) => s.exportResult)
  const runExport = useAppStore((s) => s.runExport)
  const openExportDir = useAppStore((s) => s.openExportDir)
  const clearExportResult = useAppStore((s) => s.clearExportResult)

  const [selected, setSelected] = useState<ExportFormat[]>(['txt', 'md', 'docx', 'epub'])

  const writtenChapters = new Set(drafts.filter((item) => item.wordCount > 0).map((item) => item.chapterNo)).size

  const toggle = (format: ExportFormat): void => {
    setSelected((current) =>
      current.includes(format) ? current.filter((item) => item !== format) : [...current, format]
    )
    clearExportResult()
  }

  const handleExport = async (): Promise<void> => {
    await runExport(selected)
  }

  return (
    <Modal title="导出成书" size="md" onClose={onClose}>
      <p className="text-xs leading-5 text-ink-muted">
        当前有 {writtenChapters} 章正文可导出；未写的章节会跳过。导出文件默认落在「文档 / Inkwell 导出 / 书名」。
      </p>

      <div className="mt-4 grid grid-cols-2 gap-2">
        {FORMATS.map((format) => (
          <label
            key={format.key}
            className={`transition-ink flex cursor-pointer items-start gap-2 rounded-card border p-3 ${
              selected.includes(format.key)
                ? 'border-ink-primary bg-ink-primary-soft'
                : 'border-ink-border bg-ink-surface hover:border-ink-border-strong'
            }`}
          >
            <input
              type="checkbox"
              checked={selected.includes(format.key)}
              onChange={() => toggle(format.key)}
              className="mt-0.5 h-4 w-4 accent-ink-primary"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-ink-text">{format.label}</span>
              <span className="block text-xs text-ink-muted">{format.hint}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <Button
          variant="primary"
          loading={loading}
          disabled={loading || selected.length === 0 || writtenChapters === 0}
          onClick={() => void handleExport()}
        >
          {loading ? '导出中…' : `导出选中格式（${selected.length}）`}
        </Button>
        {writtenChapters === 0 && <span className="text-xs text-ink-warning">还没有正文可导出</span>}
      </div>

      {exportResult && (
        <div className="mt-4 rounded-card border border-ink-success-border bg-ink-success-soft p-3 text-xs text-ink-success">
          <div className="flex items-center gap-2">
            <span className="font-medium">导出完成</span>
            <span>共 {exportResult.files.length} 个文件</span>
            <button
              type="button"
              onClick={() => void openExportDir(exportResult.dir)}
              className="ml-auto font-medium underline"
            >
              打开目录
            </button>
          </div>
          <ul className="mt-2 space-y-0.5">
            {exportResult.files.map((file) => (
              <li key={file.format} className="truncate">
                {file.format.toUpperCase()} · {(file.bytes / 1024).toFixed(1)} KB · {file.chapters} 章 · {file.path}
              </li>
            ))}
          </ul>
          {exportResult.skippedChapters.length > 0 && (
            <p className="mt-1 text-ink-warning">已跳过无正文的章节：{exportResult.skippedChapters.join('、')}</p>
          )}
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <Button variant="secondary" onClick={onClose}>
          完成
        </Button>
      </div>
    </Modal>
  )
}