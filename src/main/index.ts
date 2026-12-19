import { join } from 'node:path'
import { BrowserWindow, app, safeStorage, shell } from 'electron'
import { checkpointWal, closeDatabase, getDatabasePath, initDatabase, isDatabaseOpen, optimizeDatabase } from './db/client'
import { markStaleRunsInterrupted } from './db/pipeline-repo'
import { registerIpcHandlers } from './ipc'
import { setSecretCrypto } from './security/secrets'
import { bootstrapLibraries } from './library/registry'
import { gracefulShutdown, isQuitting, registerInterval } from './lifecycle'

const isSmokeRun = process.argv.includes('--smoke')
const isLlmSmokeRun = process.argv.includes('--smoke-llm')
const isM3SmokeRun = process.argv.includes('--smoke-m3')
const isM4SmokeRun = process.argv.includes('--smoke-m4')
const isM12SmokeRun = process.argv.includes('--smoke-m12')
const isM13SmokeRun = process.argv.includes('--smoke-m13')
const isM14SmokeRun = process.argv.includes('--smoke-m14')

const isAnySmokeRun =
  isSmokeRun ||
  isLlmSmokeRun ||
  isM3SmokeRun ||
  isM4SmokeRun ||
  isM12SmokeRun ||
  isM13SmokeRun ||
  isM14SmokeRun

// 冒烟自检使用独立目录，且不做书库引导（沿用固定库路径）
if (isAnySmokeRun) {
  app.setPath('userData', join(app.getPath('temp'), 'inkwell-smoke'))
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#f7f6f3',
    title: 'Inkwell',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow.show())

  // 外链交给系统浏览器，避免在应用内打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void mainWindow.loadURL(rendererUrl)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

/** 启动后的后台维护：定时合并 WAL 并按需重统计 */
function scheduleMaintenance(): void {
  // M14-C：每 2 小时合并 WAL 并让 SQLite 按需重统计，
  // 避免长时间会话下 -wal 无限增长、查询计划脱离真实数据分布。
  registerInterval(() => {
    if (isQuitting() || !isDatabaseOpen()) return
    try {
      checkpointWal()
      optimizeDatabase()
    } catch (error) {
      console.error('[inkwell] wal checkpoint / optimize failed:', error)
    }
  }, 2 * 60 * 60 * 1000)
}

app.whenReady().then(async () => {
  // 注入系统级密钥加密
  setSecretCrypto(safeStorage)

  if (isAnySmokeRun) {
    const dbFile = join(app.getPath('userData'), 'inkwell.db')
    initDatabase(dbFile)
    console.log(`[inkwell] database ready: ${dbFile}`)

    // M12-B：各套自检按需动态 import，避免把 smoke 及其依赖（导出等）打进启动 bundle
    if (isSmokeRun) return (await import('./smoke')).runSmoke()
    if (isLlmSmokeRun) return void (await import('./smoke-llm')).runSmokeLlm()
    if (isM3SmokeRun) return void (await import('./smoke-m3')).runSmokeM3()
    if (isM4SmokeRun) return void (await import('./smoke-m4')).runSmokeM4()
    if (isM12SmokeRun) return void (await import('./smoke-m12')).runSmokeM12()
    if (isM13SmokeRun) return void (await import('./smoke-m13')).runSmokeM13()
    if (isM14SmokeRun) return void (await import('./smoke-m14')).runSmokeM14()
    return
  }

  // ---------- 正常启动：书库引导 ----------
  // 书库引导必须「永不抛错」：即使库打不开，也要把窗口开起来，
  // 而不是看到一个打不开的应用。
  try {
    const bootstrap = bootstrapLibraries()
    console.log(`[inkwell] library ready: ${getDatabasePath() || '(none)'}`)
    if (bootstrap.needsAttention) {
      console.warn(`[inkwell] library attention: ${bootstrap.attentionMessage}`)
    }
  } catch (error) {
    console.error('[inkwell] library bootstrap failed:', error)
  }

  // 上次异常退出遗留的连写任务标记为中断，供用户从断点继续（无库时跳过）
  if (isDatabaseOpen()) {
    try {
      const stale = markStaleRunsInterrupted()
      if (stale > 0) console.log(`[inkwell] marked ${stale} stale pipeline run(s) as interrupted`)
    } catch (error) {
      console.error('[inkwell] marking stale runs failed:', error)
    }
  }

  scheduleMaintenance()
  registerIpcHandlers()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  // 自检运行期间不要因为临时窗口被销毁而退出：
  // 自检自己用 app.exit(0/1) 收尾，这里一旦 app.quit 就会把数据库关掉，
  // 后续清理逻辑会以「数据库尚未初始化」失败。
  if (isAnySmokeRun) return
  if (process.platform !== 'darwin') app.quit()
})

// 优雅退出：先回收资源（中断在途请求 / 清定时器 / checkpoint 关库），再真正退出
let quitPrepared = false
app.on('before-quit', (event) => {
  if (quitPrepared) return
  event.preventDefault()
  quitPrepared = true
  void gracefulShutdown()
    .catch((error: unknown) => console.error('[inkwell] shutdown failed:', error))
    .finally(() => {
      try {
        app.releaseSingleInstanceLock()
      } catch {
        // 未获取过单实例锁时调用是安全的空操作
      }
      app.exit(0)
    })
})

app.on('will-quit', () => {
  // 兜底：正常路径已在 before-quit 里 closeDatabase（幂等）
  closeDatabase()
})
