import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BrowserWindow, app } from 'electron'
import { registerIpcHandlers } from './ipc'

/**
 * M19 补充：真实渲染自检（可选，`electron . --smoke-render`）。
 *
 * 裁剪掉 dxcompiler / vk_swiftshader / ffmpeg 等可选运行库后，主进程 smoke 只能证明
 * Node 侧正常；这里真的开一个 BrowserWindow 加载渲染产物，断言：
 *   1. 书架首屏渲染出标题与空态文案；
 *   2. 页面按钮可交互元素存在；
 *   3. `capturePage()` 得到的 PNG 非空白（体积明显大于纯色图）；
 * 并把截图写到临时目录（inkwell-render-smoke.png）便于人工查看。
 *
 * 不放入 smoke:all / CI verify:pack 默认探针（CI 运行器无桌面会话，隐藏窗口抓帧不稳定）。
 */
export async function runSmokeRender(): Promise<void> {
  const checks: Array<[string, boolean]> = []
  let win: BrowserWindow | null = null

  try {
    // 渲染进程启动后会调 project:list / pref:all，注册 IPC 让首屏走真实链路（空库 → 空态）
    registerIpcHandlers()
    const appPath = app.getAppPath()
    win = new BrowserWindow({
      width: 1180,
      height: 780,
      show: false,
      backgroundColor: '#f6f6f7',
      webPreferences: {
        preload: join(appPath, 'out', 'preload', 'index.js'),
        sandbox: false,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false
      }
    })
    await win.loadFile(join(appPath, 'out', 'renderer', 'index.html'))
    // 等 React 首屏与偏好读取完成
    await new Promise((resolve) => setTimeout(resolve, 900))

    const info = (await win.webContents.executeJavaScript(
      `(() => {
        const text = document.getElementById('root')?.innerText ?? ''
        return { text, buttons: document.querySelectorAll('button').length }
      })()`
    )) as { text: string; buttons: number }

    checks.push([
      `书架首屏渲染出标题与文案（含「Inkwell」与「我的书」/空态）`,
      info.text.includes('Inkwell') && (info.text.includes('我的书') || info.text.includes('还没有书'))
    ])
    checks.push([`首屏按钮可交互元素存在（${info.buttons} 个）`, info.buttons >= 3])

    const image = await win.webContents.capturePage()
    const png = image.toPNG()
    const shotPath = join(app.getPath('temp'), 'inkwell-render-smoke.png')
    writeFileSync(shotPath, png)
    checks.push([
      `首屏渲染画面非空白（PNG ${(png.length / 1024).toFixed(1)} KB，${image.getSize().width}×${image.getSize().height}）`,
      png.length > 5000 && image.getSize().width > 0 && image.getSize().height > 0
    ])
    console.log(`[smoke-render] 截图已写入：${shotPath}`)
  } catch (error) {
    checks.push(['渲染自检未抛错：' + (error instanceof Error ? error.message : String(error)), false])
  } finally {
    try {
      win?.destroy()
    } catch {
      // 忽略
    }
  }

  const failed = checks.filter(([, ok]) => !ok)
  for (const [name, ok] of checks) console.log((ok ? '  ✓ ' : '  ✗ ') + name)
  console.log('---')
  console.log('通过 ' + (checks.length - failed.length) + '/' + checks.length + ' 项检查')
  if (failed.length > 0) {
    console.log('RENDER_SMOKE_FAILED')
    app.exit(1)
    return
  }
  console.log('RENDER_SMOKE_OK')
  app.exit(0)
}
