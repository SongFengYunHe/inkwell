import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { app } from 'electron'
import type { LibraryBootstrap, LibraryInfo } from '@shared/types'
import {
  getLegacyDbPath,
  newLibraryId,
  readConfig,
  readLibraryFile,
  updateConfig,
  writeLibraryFile,
  type AppConfig,
  type LibraryEntry
} from './config'
import {
  closeDatabase,
  getDatabasePath,
  initDatabase,
  isDatabaseOpen,
  latestSchemaVersion,
  readSchemaVersion
} from '../db/client'
import { needsDeleteJournal } from './precheck'

/** 书库数据库文件路径 */
function libraryDbPath(entry: LibraryEntry): string {
  return join(entry.path, 'inkwell.db')
}

/** 最近一次启动解析结果（避免每次请求都重开数据库） */
let lastBootstrap: LibraryBootstrap | null = null

function getActiveEntry(): LibraryEntry | null {
  const config = readConfig()
  if (!config.activeLibraryId) return null
  return config.libraries.find((item) => item.id === config.activeLibraryId) ?? null
}

function toInfo(entry: LibraryEntry): LibraryInfo {
  const dbPath = libraryDbPath(entry)
  const available = existsSync(entry.path) && existsSync(dbPath)
  return {
    id: entry.id,
    name: entry.name,
    path: entry.path,
    createdAt: entry.createdAt,
    lastOpenedAt: entry.lastOpenedAt,
    schemaVersion: available ? readSchemaVersion(dbPath) : null,
    available
  }
}

function listLibraries(): LibraryInfo[] {
  return readConfig().libraries.map(toInfo)
}

/** 默认书库位置：优先 D 盘（若存在），否则「文档 / Inkwell 书库」 */
function defaultLibraryRoot(): string {
  const preferred = process.platform === 'win32' ? 'D:\\Inkwell书库' : join(app.getPath('home'), 'Inkwell书库')
  try {
    if (process.platform === 'win32' && existsSync('D:\\')) return preferred
  } catch {
    // 忽略探测失败
  }
  return join(app.getPath('documents'), 'Inkwell 书库')
}

/** 在 config 中登记一个新条目 */
function registerEntry(config: AppConfig, name: string, path: string, id: string): LibraryEntry {
  const now = Date.now()
  const entry: LibraryEntry = { id, name, path: resolve(path), createdAt: now, lastOpenedAt: now }
  config.libraries.push(entry)
  config.activeLibraryId = id
  return entry
}

/** 打开指定书库（先关旧库、checkpoint，再开新库） */
function openLibrary(id: string): LibraryInfo {
  const config = readConfig()
  const entry = config.libraries.find((item) => item.id === id)
  if (!entry) throw new Error(`书库不存在：${id}`)
  if (!existsSync(entry.path)) throw new Error(`书库目录不存在：${entry.path}`)

  const previousActiveId = config.activeLibraryId
  const reopen = (target: LibraryEntry): void => {
    initDatabase(libraryDbPath(target), {
      journalMode: needsDeleteJournal(target.path) ? 'DELETE' : 'WAL'
    })
  }

  closeDatabase()
  try {
    // R2：先把新库打开（含迁移）验证可用，再一次性原子切换 config 指针，
    // 最后才写 library.json —— library.json 只是元信息，写失败不影响可用性。
    reopen(entry)
    updateConfig((current) => {
      current.activeLibraryId = id
      const target = current.libraries.find((item) => item.id === id)
      if (target) target.lastOpenedAt = Date.now()
    })
    writeLibraryFile(entry.path, {
      id: entry.id,
      name: entry.name,
      createdAt: entry.createdAt,
      schemaVersion: latestSchemaVersion()
    })
  } catch (error) {
    // 打开失败时不能留下「配置指向打不开的库」：先回到原来的活动库，再抛出。
    closeDatabase()
    const previous =
      previousActiveId && previousActiveId !== id
        ? config.libraries.find((item) => item.id === previousActiveId)
        : undefined
    if (previous && existsSync(libraryDbPath(previous))) {
      try {
        reopen(previous)
      } catch {
        closeDatabase()
      }
    }
    throw error
  }

  return toInfo({ ...entry, lastOpenedAt: Date.now() })
}

/** 新建书库：目录可不存在（会创建） */
function createLibrary(input: { name: string; path: string }): LibraryInfo {
  const name = input.name.trim()
  if (!name) throw new Error('书库名称不能为空')
  const target = resolve(input.path)

  const dbPath = join(target, 'inkwell.db')
  const existing = readConfig().libraries.find((item) => resolve(item.path) === target)
  if (existing) throw new Error('该目录已登记为书库，请直接切换')
  if (existsSync(dbPath)) throw new Error('目标目录已存在 inkwell.db，请改用「挂载已有书库」')

  mkdirSync(target, { recursive: true })
  const id = newLibraryId()
  const previousActiveId = readConfig().activeLibraryId
  updateConfig((current) => {
    registerEntry(current, name, target, id)
  })
  try {
    openLibrary(id)
  } catch (error) {
    // 回滚登记：否则 config 里会留下一个指向打不开目录的僵尸书库
    updateConfig((current) => {
      current.libraries = current.libraries.filter((item) => item.id !== id)
      current.activeLibraryId = previousActiveId
    })
    const previous = previousActiveId
      ? readConfig().libraries.find((item) => item.id === previousActiveId)
      : undefined
    if (previous && existsSync(libraryDbPath(previous))) {
      try {
        openLibrary(previous.id)
      } catch {
        closeDatabase()
      }
    }
    throw error
  }
  return toInfo(readConfig().libraries.find((item) => item.id === id)!)
}

/** 挂载已有书库目录（必须已存在 inkwell.db） */
function addLibrary(input: { name: string; path: string }): LibraryInfo {
  const target = resolve(input.path)
  const dbPath = join(target, 'inkwell.db')
  if (!existsSync(dbPath)) throw new Error('该目录下没有 inkwell.db，无法挂载')

  const meta = readLibraryFile(target)
  const name = input.name.trim() || meta?.name || '未命名书库'

  const duplicated = readConfig().libraries.find((item) => resolve(item.path) === target)
  if (duplicated) throw new Error('该目录已登记为书库，请直接切换')

  // library.json 里的 id 可能与本机另一本书库重名（常见于直接复制别人的书库目录）。
  // 若沿用同一个 id，登记会被跳过，随后 openLibrary 命中的是那本旧书——
  // 界面提示「挂载成功」，实际打开的是另一本书。这里改为分配新 id，
  // openLibrary 会把新 id 写回目标库的 library.json。
  const duplicatedId = Boolean(meta?.id) && readConfig().libraries.some((item) => item.id === meta?.id)
  const id = duplicatedId ? newLibraryId() : (meta?.id ?? newLibraryId())
  updateConfig((current) => {
    registerEntry(current, name, target, id)
  })
  openLibrary(id)
  return toInfo(readConfig().libraries.find((item) => item.id === id)!)
}

/**
 * 启动时解析书库：
 * 1) 首次升级且 userData 有旧库 → 登记为「默认书库」
 * 2) 全新安装 → 自动在默认位置建库（0 门槛）
 * 3) 活动库失效 → 尽量回退到其他可用库（保证应用可用），并提示
 */
export function bootstrapLibraries(): LibraryBootstrap {
  const legacyDbPath = getLegacyDbPath()
  const legacyDbExists = existsSync(legacyDbPath)

  const config = readConfig()
  let needsAttention = false
  let attentionMessage = ''

  if (config.libraries.length === 0 && legacyDbExists) {
    // 情景 1：升级 —— 旧库原地登记为「默认书库」，绝不自动搬数据
    const id = newLibraryId()
    const registered = updateConfig((current) => {
      if (current.libraries.length === 0) {
        registerEntry(current, '默认书库', app.getPath('userData'), id)
        current.migratedFromUserData = false
      }
    })
    try {
      const entry = registered.libraries.find((item) => item.id === id)
      if (entry) openLibrary(entry.id)
    } catch (error) {
      needsAttention = true
      attentionMessage = `打开旧书库失败：${errorMessage(error)}`
      closeDatabase()
    }
  } else if (config.libraries.length === 0) {
    // 情景 2：全新安装 —— 在默认位置建库并立即打开（0 门槛）。
    // 这里必须「建好并打开」，不能只登记条目：只登记不建库会让启动时报
    // 「找不到书库文件」的假故障，并留下一个永远「文件缺失」的僵尸书库。
    try {
      ensureLibraryAt(defaultLibraryRoot(), '我的书库')
    } catch {
      try {
        const target = join(app.getPath('userData'), 'library')
        mkdirSync(target, { recursive: true })
        ensureLibraryAt(target, '我的书库')
      } catch (fallbackError) {
        needsAttention = true
        attentionMessage = `无法创建书库：${errorMessage(fallbackError)}`
        closeDatabase()
      }
    }
  } else {
    // 情景 3：已有配置 —— 打开活动库；失效则先回退到其他可用库，再兜底重建
    const active =
      config.libraries.find((item) => item.id === config.activeLibraryId) ?? config.libraries[0]
    if (existsSync(libraryDbPath(active))) {
      try {
        openLibrary(active.id)
      } catch (error) {
        needsAttention = true
        attentionMessage = `打开书库失败：${errorMessage(error)}。已尝试切换到其他可用书库。`
        closeDatabase()
        // 活动库损坏时也要像「文件缺失」那样尝试其它库，否则用户会以「无数据库」状态启动
        const alternative = config.libraries.find(
          (item) => item.id !== active.id && existsSync(libraryDbPath(item))
        )
        if (alternative) {
          try {
            openLibrary(alternative.id)
          } catch {
            closeDatabase()
          }
        }
      }
    } else {
      needsAttention = true
      attentionMessage = `找不到书库文件：${libraryDbPath(active)}。可在「书库」页重新定位，或挂载其他书库。`
      const fallback = config.libraries.find(
        (item) => item.id !== active.id && existsSync(libraryDbPath(item))
      )
      if (fallback) {
        try {
          openLibrary(fallback.id)
        } catch {
          closeDatabase()
        }
      } else {
        try {
          ensureLibraryAt(defaultLibraryRoot(), '我的书库')
        } catch {
          try {
            const target = join(app.getPath('userData'), 'library')
            mkdirSync(target, { recursive: true })
            ensureLibraryAt(target, '我的书库')
          } catch {
            closeDatabase()
          }
        }
      }
    }
  }

  const refreshed = readConfig()
  const result: LibraryBootstrap = {
    activeLibraryId: refreshed.activeLibraryId,
    libraries: listLibraries(),
    needsAttention,
    attentionMessage,
    pendingMigration:
      legacyDbExists &&
      !refreshed.migratedFromUserData &&
      !refreshed.migrationDismissed &&
      isLegacyActive(refreshed),
    legacyDbPath: legacyDbExists ? legacyDbPath : null,
    legacyDbExists,
    databasePath: isDatabaseOpen() ? getDatabasePath() : ''
  }
  lastBootstrap = result
  if (needsAttention) console.warn(`[inkwell] library attention: ${attentionMessage}`)
  return result
}

/**
 * 打开（必要时创建）指定路径的书库。
 * 目录已登记但库文件缺失时直接打开该条目（openLibrary 会重建数据库文件），
 * 避免「登记了条目却没有库文件」的僵尸书库。
 */
function ensureLibraryAt(path: string, name: string): LibraryInfo {
  const target = resolve(path)
  const registered = readConfig().libraries.find((item) => resolve(item.path) === target)
  if (registered) {
    if (!existsSync(libraryDbPath(registered))) {
      console.warn(`[inkwell] library file missing, recreating: ${libraryDbPath(registered)}`)
    }
    return openLibrary(registered.id)
  }
  if (existsSync(join(target, 'inkwell.db'))) return addLibrary({ name, path: target })
  return createLibrary({ name, path: target })
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * 读取当前书库状态（不重开数据库）。
 * 渲染进程每次进入设置页都调用，必须廉价且无副作用；
 * needsAttention 按「当前」状态实时判定，用户在书库页修好后警告立即消失。
 */
export function getBootstrapState(): LibraryBootstrap {
  if (!lastBootstrap) return bootstrapLibraries()
  const config = readConfig()
  const active = getActiveEntry()
  const dbOpen = isDatabaseOpen()
  const activeMissing = active ? !existsSync(libraryDbPath(active)) : false
  const attention = !dbOpen || activeMissing
  const legacyDbPath = getLegacyDbPath()
  const legacyDbExists = existsSync(legacyDbPath)
  return {
    activeLibraryId: active?.id ?? null,
    libraries: listLibraries(),
    databasePath: dbOpen ? getDatabasePath() : '',
    needsAttention: attention,
    attentionMessage: attention ? lastBootstrap.attentionMessage : '',
    pendingMigration:
      legacyDbExists &&
      !config.migratedFromUserData &&
      !config.migrationDismissed &&
      isLegacyActive(config),
    legacyDbPath: legacyDbExists ? legacyDbPath : null,
    legacyDbExists
  }
}

function isLegacyActive(config: AppConfig): boolean {
  const entry = config.libraries.find((item) => item.id === config.activeLibraryId)
  if (!entry) return false
  return resolve(entry.path) === resolve(dirname(getLegacyDbPath()))
}
