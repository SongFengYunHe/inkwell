/**
 * M17 精简快捷键规范与速查（单一事实来源）。
 *
 * 分区约定：
 *   Ctrl+*   全局 / 工作区动作
 *   Alt+*    章节导航
 *   ?        唤起速查表（Esc 统一关闭弹层）
 *   F2 / Delete 在左侧目录树聚焦到章节行时生效
 */

export interface ShortcutSpec {
  id: string
  group: '全局' | '工作区' | '编辑器'
  keys: string
  label: string
}

export const SHORTCUTS: ShortcutSpec[] = [
  { id: 'help', group: '全局', keys: '?', label: '快捷键速查' },
  { id: 'shortcutHelpAlt', group: '全局', keys: 'Ctrl+/', label: '快捷键速查' },
  { id: 'settings', group: '全局', keys: 'Ctrl+,', label: '打开设置' },
  { id: 'bookshelf', group: '全局', keys: 'Ctrl+B', label: '返回书架' },
  { id: 'theme', group: '全局', keys: 'Ctrl+Shift+D', label: '切换深浅主题' },
  { id: 'newChapter', group: '工作区', keys: 'Ctrl+N', label: '新建章节' },
  { id: 'export', group: '工作区', keys: 'Ctrl+E', label: '导出成书' },
  { id: 'prevChapter', group: '工作区', keys: 'Alt+↑', label: '上一章' },
  { id: 'nextChapter', group: '工作区', keys: 'Alt+↓', label: '下一章' },
  { id: 'renameChapter', group: '工作区', keys: 'F2', label: '目录树中重命名选中章节' },
  { id: 'deleteChapter', group: '工作区', keys: 'Delete', label: '目录树中删除选中章节' },
  { id: 'save', group: '编辑器', keys: 'Ctrl+S', label: '立即保存当前编辑' },
  { id: 'generate', group: '编辑器', keys: 'Ctrl+Enter', label: '生成本章正文' }
]

interface ParsedKeys {
  ctrl: boolean
  shift: boolean
  alt: boolean
  key: string
}

function parseKeys(keys: string): ParsedKeys {
  const parts = keys.split('+').map((part) => part.trim())
  const key = (parts.pop() ?? '').toLowerCase()
  return {
    ctrl: parts.includes('Ctrl'),
    shift: parts.includes('Shift'),
    alt: parts.includes('Alt'),
    key
  }
}

/** 精确匹配（修饰键必须一致），避免 Ctrl+K 与 Ctrl+Shift+K 互相误触 */
export function matchesShortcut(event: KeyboardEvent, keys: string): boolean {
  const spec = parseKeys(keys)
  const ctrl = event.ctrlKey || event.metaKey
  // '?' 的字形自带 Shift，修饰键不参与判定
  if (spec.key === '?') return event.key === '?' && !ctrl && !event.altKey
  if (ctrl !== spec.ctrl || event.shiftKey !== spec.shift || event.altKey !== spec.alt) return false
  // 数字键带 Shift 时 event.key 会变成 '!' / '@'，必须按物理键判定
  if (/^[1-9]$/.test(spec.key)) return event.code === `Digit${spec.key}`
  const key = event.key.toLowerCase()
  if (spec.key === '↑') return key === 'arrowup'
  if (spec.key === '↓') return key === 'arrowdown'
  return key === spec.key
}

/**
 * 是否处于可输入上下文（输入框 / 文本域 / 可编辑元素）。
 * 单键快捷键（如 `?`）必须避开输入，否则写正文时会误触。
 */
export function isTypingContext(target: EventTarget | null): boolean {
  const node = target as HTMLElement | null
  if (!node || typeof node.tagName !== 'string') return false
  const tag = node.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || node.isContentEditable
}
