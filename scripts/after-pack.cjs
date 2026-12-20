/**
 * electron-builder 的 afterPack 钩子（Windows）：裁掉本项目运行时用不到的可选运行库。
 *
 * 依据（均已用 `--smoke-render` 打包版渲染探针正反验证）：
 *   - Inkwell 的界面是纯 DOM/CSS，不使用 WebGPU / WebGL / Vulkan；
 *   - `dxcompiler.dll` / `dxil.dll` 只服务 Dawn（WebGPU）的 D3D12 着色器编译；
 *   - `vk_swiftshader.dll` / `vk_swiftshader_icd.json` 是软件 Vulkan（WebGPU/WebGL 兜底）；
 *   - `vulkan-1.dll` 是 Vulkan 加载器（SwiftShader 已裁后无人调用）。
 * 这些文件合计约 32MB（未压缩），裁掉后应用仍用系统 D3D11 + ANGLE 正常渲染。
 *
 * 明确保留（不要裁）：
 *   - `ffmpeg.dll`：实测 Electron 渲染进程启动依赖它（裁掉后页面加载直接 ERR_FAILED）；
 *   - `d3dcompiler_47.dll`：ANGLE / D3D11 编译着色器所需；
 *   - `LICENSES.chromium.html` / `LICENSE.electron.txt`：Chromium 许可证合规文件；
 *   - `resources.pak` / `icudtl.dat` / `chrome_*_percent.pak` / `v8_context_snapshot.bin` 等 Chromium 必需资源。
 */
const { existsSync, rmSync, statSync } = require('node:fs')
const { join } = require('node:path')

/** 相对 win-unpacked 根目录的可选运行库（不存在则跳过，幂等） */
const PRUNABLE_OPTIONAL_LIBS = [
  'dxcompiler.dll',
  'dxil.dll',
  'vk_swiftshader.dll',
  'vk_swiftshader_icd.json',
  // SwiftShader 已裁，Vulkan 加载器也无人调用（Electron 默认走 D3D11 + ANGLE）
  'vulkan-1.dll'
]

/** @param {import('electron-builder').AfterPackContext} context */
module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return
  const dir = context.appOutDir
  let freedBytes = 0
  const removed = []
  for (const name of PRUNABLE_OPTIONAL_LIBS) {
    const target = join(dir, name)
    if (!existsSync(target)) continue
    try {
      const size = statSync(target).size
      rmSync(target, { force: true })
      freedBytes += size
      removed.push(name)
    } catch (error) {
      console.warn(`[after-pack] 跳过 ${name}：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  if (removed.length > 0) {
    console.log(
      `[after-pack] 已裁剪可选运行库 ${removed.length} 项（${removed.join(', ')}），共释放 ${(freedBytes / 1024 / 1024).toFixed(1)} MB`
    )
  }
}
