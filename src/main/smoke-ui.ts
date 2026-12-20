import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { IpcChannel, prefSetSchema } from '@shared/ipc'
import { closeDatabase, latestSchemaVersion } from './db/client'
import { listUiPrefs, removeUiPref, resetUiPrefs, setUiPref } from './db/ui-pref-repo'

/**
 * M19 界面契约自检：`electron . --smoke-ui`
 *
 * 主进程无法真开一个可交互的 React DOM，因此这里断言**构建产物里的界面契约**
 * 与运行时偏好存储：
 *   1. 书库 schema 已升到 v11（含 ui_pref）；
 *   2. 工作区布局记忆 `ws:<projectId>` 的 ui_pref 往返 / 覆盖 / 删除 / 重置；
 *   3. pref 通道常量 + 新增的 pipeline:discard 通道齐备；
 *   4. 渲染产物包含新骨架的关键交互文案与标记（Binder 行 data-binder-chapter、
 *      「细纲 / 正文」两段式 Tab、「生成本章 / 续写 / 重写 / 润色」底部操作条、
 *      连写状态条 / 断点续跑条、资料四项、模型页 / 设置页文案、精简快捷键）；
 *   5. 渲染产物不再包含旧机制（命令面板 / 布局预设 / 跟随阶段 / 工具栏固定 / 整本体检 / 一键修复 …）；
 *   6. preload 产物不再暴露已删除的通道（MCP / 导入 / 审计 / 回收站 / 备份 / 迁移 / 更新 / 检索 …）。
 */
const REQUIRED_UI_TEXT: string[] = [
  'data-binder-chapter',
  '章节面板',
  '细纲',
  '正文',
  '生成本章',
  '续写',
  '重写',
  '润色',
  'AI 补全细纲',
  '设定与大纲',
  '分卷管理',
  '人物卡',
  '真相文件',
  '连写中',
  '有未完成的连写',
  '继续连写',
  '给后续章节的额外要求（Steer）',
  '我的书',
  '新建项目',
  '模型接入',
  '角色与模型',
  '自定义反代',
  '用量',
  '外观',
  '关于'
]

const REQUIRED_SHORTCUTS: string[] = [
  'Ctrl+Enter',
  'Ctrl+S',
  'Ctrl+N',
  'Ctrl+E',
  'Ctrl+B',
  'Alt+↑',
  'Alt+↓',
  'Ctrl+Shift+D',
  'Ctrl+/'
]

const REMOVED_UI_TEXT: string[] = [
  '命令面板',
  '布局预设：专注写作',
  '跟随写作阶段自动前置',
  '右键工具栏可固定',
  '整本体检',
  '一键修复',
  '迁移向导',
  '题材包',
  '专注模式',
  'MCP'
]

const REMOVED_PRELOAD_CHANNELS: string[] = [
  'mcp-launch',
  'import:analyze',
  'audit:book',
  'trash:list',
  'backup:create',
  'library:migrate',
  'update:check',
  'pack:export',
  'search:query',
  'draft:audit'
]

function readRendererBundle(): string {
  const dir = join(app.getAppPath(), 'out', 'renderer', 'assets')
  const entry = readdirSync(dir).find((name) => /^index-.*\.js$/.test(name))
  if (!entry) throw new Error(`未找到渲染产物 JS：${dir}`)
  return readFileSync(join(dir, entry), 'utf8')
}

function readPreloadBundle(): string {
  return readFileSync(join(app.getAppPath(), 'out', 'preload', 'index.js'), 'utf8')
}

export async function runSmokeUi(): Promise<void> {
  const checks: Array<[string, boolean]> = []

  try {
    resetUiPrefs()

    /* ---------- 1. schema ---------- */
    checks.push([`书库 schema 为 v${latestSchemaVersion()}（含 ui_pref）`, latestSchemaVersion() >= 11])

    /* ---------- 2. 工作区布局记忆（ws:<projectId>）往返 ---------- */
    const wsValue = JSON.stringify({ binderWidth: 260, binderCollapsed: false, chapterTab: 'draft' })
    setUiPref('ws:42', wsValue)
    const first = listUiPrefs()['ws:42']
    setUiPref('ws:42', wsValue.replace('draft', 'brief'))
    const second = listUiPrefs()['ws:42']
    const parsed = JSON.parse(second ?? '{}') as { binderWidth?: number; chapterTab?: string }
    checks.push([
      '工作区布局记忆 ws:<projectId> 往返 / 覆盖',
      first === wsValue && parsed.binderWidth === 260 && parsed.chapterTab === 'brief' && Object.keys(listUiPrefs()).length === 1
    ])
    removeUiPref('ws:42')
    checks.push(['removeUiPref 后工作区键消失', !('ws:42' in listUiPrefs())])
    setUiPref('ws:1', '{"binderWidth":320}')
    resetUiPrefs()
    checks.push(['resetUiPrefs() 后偏好清空', Object.keys(listUiPrefs()).length === 0])

    /* ---------- 3. 校验与通道常量 ---------- */
    checks.push([
      'prefSetSchema 拒绝空 key、接受工作区键',
      prefSetSchema.safeParse({ key: '', value: 'x' }).success === false &&
        prefSetSchema.safeParse({ key: 'ws:1', value: '{}' }).success === true
    ])
    checks.push([
      'pref 与 pipeline:discard 通道常量齐备',
      IpcChannel.prefAll === 'pref:all' &&
        IpcChannel.prefSet === 'pref:set' &&
        IpcChannel.prefRemove === 'pref:remove' &&
        IpcChannel.prefReset === 'pref:reset' &&
        IpcChannel.pipelineDiscard === 'pipeline:discard'
    ])

    /* ---------- 4. 渲染产物：新骨架契约 ---------- */
    const renderer = readRendererBundle()
    const missingUi = REQUIRED_UI_TEXT.filter((text) => !renderer.includes(text))
    checks.push([
      `渲染产物包含新工作区 / 模型页 / 设置页关键文案（${REQUIRED_UI_TEXT.length} 项）` +
        (missingUi.length > 0 ? `，缺少：${missingUi.join('、')}` : ''),
      missingUi.length === 0
    ])

    const missingShortcuts = REQUIRED_SHORTCUTS.filter((text) => !renderer.includes(text))
    checks.push([
      `渲染产物包含精简后快捷键（${REQUIRED_SHORTCUTS.length} 项）` +
        (missingShortcuts.length > 0 ? `，缺少：${missingShortcuts.join('、')}` : ''),
      missingShortcuts.length === 0
    ])

    const leftoverUi = REMOVED_UI_TEXT.filter((text) => renderer.includes(text))
    checks.push([
      '渲染产物不再包含旧机制文案（命令面板 / 预设 / 跟随阶段 / 工具栏固定 / 体检 / 修复 …）' +
        (leftoverUi.length > 0 ? `，仍存在：${leftoverUi.join('、')}` : ''),
      leftoverUi.length === 0
    ])

    /* ---------- 5. preload 契约：新通道在、旧通道消失 ---------- */
    const preload = readPreloadBundle()
    checks.push([
      'preload 暴露 pipeline:discard 与 pref:set',
      preload.includes('pipeline:discard') && preload.includes('pref:set')
    ])
    const leftoverChannels = REMOVED_PRELOAD_CHANNELS.filter((text) => preload.includes(text))
    checks.push([
      'preload 不再暴露已删除功能通道（MCP / 导入 / 审计 / 回收站 / 备份 / 迁移 / 更新 / 检索 …）' +
        (leftoverChannels.length > 0 ? `，仍存在：${leftoverChannels.join('、')}` : ''),
      leftoverChannels.length === 0
    ])
  } catch (error) {
    checks.push(['自检执行未抛错：' + (error instanceof Error ? error.message : String(error)), false])
  } finally {
    try {
      resetUiPrefs()
    } catch {
      // 清理失败不影响结论
    }
    try {
      closeDatabase()
    } catch {
      // 忽略
    }
  }

  const failed = checks.filter(([, ok]) => !ok)
  for (const [name, ok] of checks) console.log((ok ? '  ✓ ' : '  ✗ ') + name)
  console.log('---')
  console.log('通过 ' + (checks.length - failed.length) + '/' + checks.length + ' 项检查')
  if (failed.length > 0) {
    console.log('UI_SMOKE_FAILED')
    app.exit(1)
    return
  }
  console.log('UI_SMOKE_OK')
  app.exit(0)
}
