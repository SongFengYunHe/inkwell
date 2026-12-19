import { execFileSync } from 'node:child_process'
import { parse } from 'node:path'

/** 已知同步盘目录名特征（SQLite WAL 在网络同步盘上会损坏） */
const SYNC_HINTS: Array<{ match: RegExp; name: string }> = [
  { match: /onedrive/i, name: 'OneDrive' },
  { match: /dropbox/i, name: 'Dropbox' },
  { match: /google\s*drive|googledrive/i, name: 'Google Drive' },
  { match: /jianguoyun|坚果云/i, name: '坚果云' },
  { match: /icloud/i, name: 'iCloud' },
  { match: /box\s*sync|boxdrive/i, name: 'Box' },
  { match: /nutstore/i, name: '坚果云' }
]

function detectSyncProvider(path: string): string | null {
  for (const hint of SYNC_HINTS) {
    if (hint.match.test(path)) return hint.name
  }
  // 环境变量兜底：同步盘常把库放在 %OneDrive% 等目录下
  for (const [envKey, name] of [
    ['OneDrive', 'OneDrive'],
    ['OneDriveConsumer', 'OneDrive'],
    ['OneDriveCommercial', 'OneDrive']
  ] as const) {
    const root = process.env[envKey]
    if (root && isInside(path, root)) return name
  }
  return null
}

function isInside(child: string, parent: string): boolean {
  const normalizedChild = child.replace(/\//g, '\\').toLowerCase()
  const normalizedParent = parent.replace(/\//g, '\\').toLowerCase().replace(/\\+$/, '')
  return normalizedChild === normalizedParent || normalizedChild.startsWith(`${normalizedParent}\\`)
}

/** UNC 路径（\\server\share）或映射网络盘 */
function detectNetworkPath(path: string): boolean {
  if (/^[\\/]{2}[^\\/]/.test(path)) return true

  const root = parse(path).root
  if (!root) return false

  if (process.platform === 'win32' && /^[a-zA-Z]:\\$/.test(root)) {
    try {
      const out = execFileSync('fsutil', ['fsinfo', 'drivetype', root], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 2_000
      })
      return /Remote|网络/i.test(out)
    } catch {
      return false
    }
  }
  return false
}

/** 该目录是否需要降级 journal 模式（同步盘 / 网络盘） */
export function needsDeleteJournal(path: string): boolean {
  return detectSyncProvider(path) !== null || detectNetworkPath(path)
}
