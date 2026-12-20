import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { app } from 'electron'
import type { PipelineEvent } from '@shared/types'
import { checkpointWal, closeDatabase, latestSchemaVersion, optimizeDatabase } from './db/client'
import { explainQuery } from './db/query-plan'
import { createProject, deleteProject, listBriefs, listDrafts, listProjects } from './db/repositories'
import { listCharacters, listMemoryChapters, listThreads, removeCharacter, saveCharacter } from './db/memory-repo'
import { createRun, listSteps, latestRun, updateRun } from './db/pipeline-repo'
import { listVolumes, saveVolume } from './db/volume-repo'
import { getTruthFiles } from './engine/truth'
import { abortPipeline, runPipeline } from './engine/run'
import { exportProject } from './export'
import { buildZip, extractZipEntry, listZipEntries } from './export/zip'
import { runWizard } from './llm/wizard'
import { deleteProvider, listProviders, saveProvider } from './providers/store'

/**
 * M19 核心写作闭环自检：`electron . --smoke-core`
 *
 * 起一个本地 OpenAI 兼容假端点，覆盖：
 *   一句话向导（设定/大纲/细纲/分卷）→ 连写整本（装配/起草/记忆）→ 真相文件投影
 *   → 人物卡手工 CRUD → 中途中断 → 断点续跑 → Steer 注入
 *   → 导出 TXT/MD/DOCX/EPUB（回读容器校验）→ 热点查询索引 / schema / 维护动作。
 * 无需任何真实 API Key。由旧 smoke-m3 + smoke-m4 + smoke-m14 收敛而来。
 */
const PROJECT_NAME = '__inkwell_smoke_core__'
const TOTAL_CHAPTERS = 6
const WORDS_PER_CHAPTER = 300

const OUTLINE_JSON = JSON.stringify({
  premise: '少年林川在山道上捡到一柄会说话的古剑，从此卷入修真界的旧怨。',
  worldbuilding: '九州修真界，剑修为尊，古剑为上古遗物。',
  protagonist: '林川，十六岁山野少年，性情坚韧。',
  goldenFinger: '古剑中封存着一位上古剑修的残魂，可授剑诀。',
  style: '克制冷峻，重意境',
  coreOutline: '第一卷 山雨\n第一章：开端\n第二章：发展\n第三章：结局'
})

const BRIEFS_JSON = JSON.stringify(
  Array.from({ length: TOTAL_CHAPTERS }, (_, index) => index + 1).map((no) => ({
    chapterNo: no,
    title: `第${no}章标题`,
    purpose: `第${no}章的目的`,
    keyEvents: '夜色,山道,古剑',
    characters: ['林川', '古剑'],
    sceneBeats: ['夜行', '遇人', '惊变'],
    suspenseHook: '剑鸣'
  }))
)

const MEMORY_JSON = JSON.stringify({
  summary: '林川夜行山道，遇一受伤之人，火把逼近，古剑震颤。',
  characterStates: [
    { name: '林川', state: '警觉', location: '山道', power: '未觉醒', items: ['古剑'], recent: '夜行遇人' },
    { name: '古剑', state: '震颤', location: '林川手中', power: '沉寂', items: [], recent: '回应危机' }
  ],
  continuityFacts: {
    worldState: '山道出现来历不明的追兵',
    timeline: '当夜',
    resourceLedger: '林川获得古剑',
    facts: ['古剑会在危机时震颤']
  },
  threadUpdates: [{ title: '古剑认主', type: 'hook', event: 'planted', evidence: '古剑在掌中震颤' }]
})

const PROSE_PARAGRAPHS = [
  '夜色如墨，山道上一人一剑，林川握紧了那柄古剑。风从谷底卷上来，吹得衣袍猎猎作响。古剑在他掌中轻轻震颤，像是在回应什么。林川停下脚步，侧耳细听山道深处的动静。远处传来一声闷响，像是有什么重物坠地。',
  '他压低身形，沿着碎石小径缓缓靠近。月光破开云层，照见崖边一道模糊的人影。那人背对着他，肩头似乎受了伤。林川握剑的手紧了紧，终究还是走了过去。剑鸣骤起，惊起满林宿鸟。',
  '崖边的人缓缓回头，露出一张苍白的面孔。林川认得这张脸，却想不起在哪里见过。对方嘴唇动了动，吐出两个字。话音未落，山道尽头亮起一串火把。林川下意识后退半步，剑尖已指向来路。火把越来越近，脚步声杂乱而急促。'
]

const PROSE = PROSE_PARAGRAPHS.join('\n')

interface MockState {
  bodies: string[]
}

function pickResponse(body: string): string {
  if (body.includes('扩展为一部长篇小说的设定与总大纲')) return OUTLINE_JSON
  if (body.includes('逐章编写细纲')) return BRIEFS_JSON
  if (body.includes('建立记忆快照')) return MEMORY_JSON
  return PROSE
}

function startMockServer(state: MockState): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    if (req.method !== 'POST' || !req.url?.includes('/chat/completions')) {
      res.writeHead(404).end('not found')
      return
    }
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      state.bodies.push(body)
      const text = pickResponse(body)

      // 一次写完所有 SSE 增量并关闭连接：避免 keep-alive 复用旧连接时在长批次里偶发挂起
      // （打包版真实运行探针必须稳定，不能靠定时器每个字符 1ms 去赌连接时序）
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'close'
      })
      const lines = Array.from(text)
        .map((ch) => `data: ${JSON.stringify({ choices: [{ delta: { content: ch } }] })}\n\n`)
        .join('')
      res.end(`${lines}data: [DONE]\n\n`)
    })
  })

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      resolve({
        baseUrl: `http://127.0.0.1:${port}/v1`,
        close: () => new Promise<void>((done) => server.close(() => done()))
      })
    })
  })
}

export async function runSmokeCore(): Promise<void> {
  const state: MockState = { bodies: [] }
  const mock = await startMockServer(state)
  const checks: Array<[string, boolean]> = []

  try {
    for (const existing of listProviders()) deleteProvider(existing.id)
    const stale = listProjects().find((item) => item.name === PROJECT_NAME)
    if (stale) deleteProject(stale.id)

    const project = createProject({
      name: PROJECT_NAME,
      genre: '仙侠',
      totalChapters: TOTAL_CHAPTERS,
      wordsPerChapter: WORDS_PER_CHAPTER,
      premise: '少年在山道上捡到一柄会说话的古剑'
    })
    saveProvider({ name: 'smoke-core-mock', baseUrl: mock.baseUrl, model: 'mock-model', apiKey: 'sk-smoke' })

    /* ------------------------------ 1. 向导：一句话 → 设定/大纲/细纲/分卷 ------------------------------ */
    await runWizard({ projectId: project.id, signal: new AbortController().signal, onProgress: () => undefined })
    checks.push(['向导生成全部细纲', listBriefs(project.id).length === TOTAL_CHAPTERS])

    const volumes = listVolumes(project.id)
    const savedVolumes = volumes[0]
      ? saveVolume({ id: volumes[0].id, projectId: project.id, idx: volumes[0].idx, title: '山雨', synopsis: '开局卷' })
      : []
    checks.push([
      '细纲保存自动建卷且可编辑卷名',
      volumes.length >= 1 && savedVolumes.some((item) => item.title === '山雨' && item.synopsis === '开局卷')
    ])

    /* ------------------------------ 2. 人物卡手工 CRUD ------------------------------ */
    const manualCharacters = saveCharacter({ projectId: project.id, name: '测试配角', role: '配角', csState: '待命' })
    const hasManual = listCharacters(project.id).some((item) => item.name === '测试配角')
    const manualCard = manualCharacters.find((item) => item.name === '测试配角')
    if (manualCard) removeCharacter(manualCard.id)
    checks.push([
      '人物卡手工新建 / 列出 / 删除',
      hasManual && !listCharacters(project.id).some((item) => item.name === '测试配角')
    ])

    /* ------------------------------ 3. 连写：全自动写完 6 章 ------------------------------ */
    const firstRun = createRun({ projectId: project.id, fromCh: 1, toCh: TOTAL_CHAPTERS, requireAccept: false })
    const events: PipelineEvent[] = []
    await runPipeline({
      requestId: 'smoke-core-run-1',
      run: firstRun,
      emit: (event) => events.push(event)
    })

    const afterFirst = latestRun(project.id)
    const drafts = listDrafts(project.id).filter((item) => item.content.trim())
    const memories = listMemoryChapters(project.id)

    checks.push(['连写任务标记为完成', afterFirst?.status === 'done'])
    checks.push(['自动写完 6 章正文', drafts.length === TOTAL_CHAPTERS])
    checks.push(['每章都建立了记忆快照', memories.length === TOTAL_CHAPTERS])
    checks.push(['连写过程推送了章节完成事件', events.some((item) => item.type === 'chapter_done')])

    /* ------------------------------ 4. 记忆投影与七个真相文件 ------------------------------ */
    const characters = listCharacters(project.id)
    const threads = listThreads(project.id)
    checks.push(['角色矩阵已投影（含林川）', characters.some((item) => item.name === '林川' && item.csUpdatedCh > 0)])
    checks.push(['伏笔台账已登记（古剑认主）', threads.some((item) => item.title === '古剑认主')])

    const truth = getTruthFiles(project.id)
    checks.push([
      '七个真相文件齐备',
      truth.worldState.length > 0 &&
        truth.characterMatrix.length >= 2 &&
        truth.pendingHooks.length >= 1 &&
        truth.chapterSummaries.length === TOTAL_CHAPTERS &&
        truth.subplotBoard.length >= 0 &&
        truth.timeline.length > 0 &&
        truth.resourceLedger.length > 0
    ])

    /* ------------------------------ 5. 断点恢复：中断 → 续跑 ------------------------------ */
    const secondRun = createRun({ projectId: project.id, fromCh: 1, toCh: TOTAL_CHAPTERS, requireAccept: false })
    let doneCount = 0
    await runPipeline({
      requestId: 'smoke-core-run-2',
      run: secondRun,
      emit: (event) => {
        if (event.type === 'chapter_done') {
          doneCount += 1
          if (doneCount === 2) abortPipeline('smoke-core-run-2')
        }
      }
    })

    const interrupted = latestRun(project.id)
    const stepsAfterInterrupt = listSteps(secondRun.id)
    checks.push(['中断后状态为 aborted', interrupted?.status === 'aborted'])
    checks.push(['中断后 cursor 停在断点章', (interrupted?.cursor ?? 0) === 3])
    checks.push([
      '断点前已完成的章节步骤均已落盘（可复用）',
      stepsAfterInterrupt.filter((step) => step.chapterNo <= 2 && step.ok).length >= 6
    ])

    const resumedRun = updateRun(secondRun.id, { status: 'running' })
    const resumeEvents: PipelineEvent[] = []
    await runPipeline({
      requestId: 'smoke-core-run-2-resume',
      run: resumedRun,
      emit: (event) => resumeEvents.push(event)
    })

    const afterResume = latestRun(project.id)
    const chaptersWrittenAfterResume = new Set(
      resumeEvents.filter((item) => item.type === 'chapter_done').map((item) => item.chapterNo)
    )
    checks.push(['续跑后任务完成', afterResume?.status === 'done'])
    checks.push([
      '续跑只补写了断点之后的章节（未重跑第 1、2 章）',
      chaptersWrittenAfterResume.has(3) && !chaptersWrittenAfterResume.has(1) && !chaptersWrittenAfterResume.has(2)
    ])
    checks.push([
      '续跑后覆盖的章节数仍为 6（记忆按章幂等）',
      new Set(listDrafts(project.id).filter((item) => item.content.trim()).map((item) => item.chapterNo)).size ===
        TOTAL_CHAPTERS
    ])
    checks.push(['重跑后记忆快照未膨胀', listMemoryChapters(project.id).length === TOTAL_CHAPTERS])

    /* ------------------------------ 6. Steer 注入 ------------------------------ */
    const thirdRun = createRun({ projectId: project.id, fromCh: 1, toCh: 1, requireAccept: false })
    updateRun(thirdRun.id, { steerGuidance: '__STEER_MARKER__' })
    await runPipeline({
      requestId: 'smoke-core-run-3',
      run: updateRun(thirdRun.id, { status: 'running', steerGuidance: '__STEER_MARKER__' }),
      emit: () => undefined
    })
    checks.push(['Steer 要求进入了写作提示词', state.bodies.some((body) => body.includes('__STEER_MARKER__'))])

    /* ------------------------------ 7. 导出四格式（TXT / MD / DOCX / EPUB） ------------------------------ */
    const outDir = join(app.getPath('temp'), 'inkwell-core-export')
    const exported = await exportProject({ projectId: project.id, formats: ['txt', 'md', 'docx', 'epub'], outDir }, '')
    checks.push(['导出返回四个文件', exported.files.length === 4])
    checks.push(['每个文件均已落盘且非空', exported.files.every((file) => existsSync(file.path) && file.bytes > 0)])

    const fileOf = (format: string): string => exported.files.find((file) => file.format === format)?.path ?? ''
    const txt = readFileSync(fileOf('txt'), 'utf8')
    checks.push(['TXT 含书名与章节', txt.includes(PROJECT_NAME) && txt.includes('第 1 章') && txt.includes('第1章标题')])
    const md = readFileSync(fileOf('md'), 'utf8')
    checks.push(['MD 含书名 / 目录 / 章节标题', md.includes(`# ${PROJECT_NAME}`) && md.includes('## 目录') && md.includes('### 第 1 章')])
    const docx = readFileSync(fileOf('docx'))
    const docxEntries = listZipEntries(docx)
    const documentXml = extractZipEntry(docx, 'word/document.xml')?.toString('utf8') ?? ''
    checks.push([
      'DOCX 为合法 ZIP 且含必要部件',
      docxEntries.includes('[Content_Types].xml') &&
        docxEntries.includes('word/document.xml') &&
        documentXml.includes(PROJECT_NAME)
    ])
    const epub = readFileSync(fileOf('epub'))
    const epubEntries = listZipEntries(epub)
    const mimetype = extractZipEntry(epub, 'mimetype')?.toString('utf8') ?? ''
    checks.push([
      'EPUB 含 mimetype / container / OPF / 目录 / 分章',
      epubEntries.includes('mimetype') &&
        epubEntries.includes('META-INF/container.xml') &&
        epubEntries.includes('OEBPS/content.opf') &&
        epubEntries.includes('OEBPS/nav.xhtml') &&
        epubEntries.includes('OEBPS/toc.ncx') &&
        mimetype === 'application/epub+zip' &&
        epubEntries.filter((name) => name.startsWith('OEBPS/chapter-')).length === TOTAL_CHAPTERS
    ])
    const roundTrip = buildZip([
      { name: 'a.txt', data: '你好，世界' },
      { name: 'dir/b.bin', data: Buffer.from([1, 2, 3]) }
    ])
    checks.push([
      'ZIP 写入 / 读取往返一致',
      listZipEntries(roundTrip).join(',') === 'a.txt,dir/b.bin' &&
        extractZipEntry(roundTrip, 'a.txt')?.toString('utf8') === '你好，世界'
    ])

    /* ------------------------------ 8. 数据根基：schema / 查询计划 / 维护 ------------------------------ */
    checks.push([`书库 schema 为 v${latestSchemaVersion()}（v11 含 ui_pref）`, latestSchemaVersion() >= 11])
    const draftSql =
      'SELECT id, project_id, chapter_no, version FROM chapter_draft WHERE project_id = ? AND deleted_at IS NULL ORDER BY chapter_no ASC, version DESC'
    const briefSql = 'SELECT * FROM chapter_brief WHERE project_id = ? AND deleted_at IS NULL ORDER BY chapter_no ASC'
    const indexed = (plan: string): boolean => /SEARCH|COVERING INDEX/.test(plan)
    checks.push(['正文列表查询走索引', indexed(explainQuery(draftSql, [1]))])
    checks.push(['细纲列表查询走索引', indexed(explainQuery(briefSql, [1]))])
    let maintenanceOk = true
    try {
      optimizeDatabase()
      checkpointWal()
    } catch {
      maintenanceOk = false
    }
    checks.push(['PRAGMA optimize 与 WAL checkpoint 可安全调用', maintenanceOk])

    for (const [name, passed] of checks) {
      console.log(`[smoke-core] ${passed ? '✓' : '✗'} ${name}`)
    }
    const allPassed = checks.every(([, passed]) => passed)
    console.log(`[smoke-core] result: ${allPassed ? 'CORE_OK' : 'CORE_FAILED'}`)
    process.exitCode = allPassed ? 0 : 1
  } catch (error) {
    console.log(`[smoke-core] result: CORE_FAILED (${error instanceof Error ? error.message : String(error)})`)
    process.exitCode = 1
  } finally {
    await mock.close()
    try {
      closeDatabase()
    } catch {
      // 忽略
    }
    app.quit()
  }
}
