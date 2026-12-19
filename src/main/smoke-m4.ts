import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { createProject, deleteProject, listProjects, saveBrief, saveDraft } from './db/repositories'
import { exportProject } from './export'
import { buildZip, extractZipEntry, listZipEntries } from './export/zip'

/**
 * M4 端到端自检：`electron . --smoke-m4`
 * 覆盖四种格式导出（TXT / MD / DOCX / EPUB）。
 * 导出用的是内置 ZIP 写入器，这里再用内置 ZIP 读取器回读校验容器结构。
 */
const PROJECT_NAME = '__inkwell_smoke_m4__'
const TOTAL_CHAPTERS = 3

/** 测试正文 */
const RAW_PROSE = [
  '总而言之，夜色如墨，山道上一人一剑。林川握紧了那柄古剑！！！风从谷底卷上来，吹得衣袍猎猎作响。古剑在他掌中轻轻震颤。',
  '他非常非常小心地压低身形，沿着碎石小径缓缓靠近。月光破开云层，照见崖边一道模糊的人影。那人背对着他，肩头似乎受了伤。',
  '林川握剑的手紧了紧，终究还是走了过去。剑鸣骤起，惊起满林宿鸟。崖边的人缓缓回头，露出一张苍白的面孔。林川认得这张脸，却想不起在哪里见过。',
  '对方嘴唇动了动，吐出两个字。话音未落，山道尽头亮起一串火把。林川下意识后退半步，剑尖已指向来路。火把越来越近，脚步声杂乱而急促。'
].join('\n')

export async function runSmokeM4(): Promise<void> {
  const checks: Array<[string, boolean]> = []
  const outDir = join(app.getPath('temp'), 'inkwell-m4-export')

  try {
    const stale = listProjects().find((item) => item.name === PROJECT_NAME)
    if (stale) deleteProject(stale.id)

    const project = createProject({
      name: PROJECT_NAME,
      genre: '仙侠',
      totalChapters: TOTAL_CHAPTERS,
      wordsPerChapter: 300,
      premise: '少年在山道上捡到一柄会说话的古剑'
    })

    // 3 章细纲；只写前 2 章，第 3 章留空以验证 skippedChapters 跳过逻辑
    for (let chapterNo = 1; chapterNo <= TOTAL_CHAPTERS; chapterNo += 1) {
      saveBrief({
        projectId: project.id,
        chapterNo,
        title: `第${chapterNo}章标题`,
        purpose: `第${chapterNo}章的目的`,
        keyEvents: '夜色,山道,古剑',
        characters: ['林川', '古剑'],
        sceneBeats: ['夜行', '遇人'],
        suspenseHook: '剑鸣'
      })
    }
    for (const chapterNo of [1, 2]) {
      saveDraft({ projectId: project.id, chapterNo, version: 1, status: 'draft', source: 'write', content: RAW_PROSE })
    }

    // ---------- 导出四种格式 ----------
    const exported = await exportProject({ projectId: project.id, formats: ['txt', 'md', 'docx', 'epub'], outDir }, '')
    checks.push(['导出返回四个文件', exported.files.length === 4])
    checks.push(['跳过无正文的第 3 章', exported.skippedChapters.join(',') === '3'])
    checks.push(['每个文件均已落盘且非空', exported.files.every((file) => existsSync(file.path) && file.bytes > 0)])

    const fileOf = (format: string): string => exported.files.find((file) => file.format === format)?.path ?? ''

    const txt = readFileSync(fileOf('txt'), 'utf8')
    checks.push(['TXT 含书名与章节', txt.includes(PROJECT_NAME) && txt.includes('第 1 章') && txt.includes('第2章标题')])
    checks.push(['TXT 带 BOM（便于 Windows 识别）', txt.charCodeAt(0) === 0xfeff])

    const md = readFileSync(fileOf('md'), 'utf8')
    checks.push(['MD 含书名 / 目录 / 章节标题', md.includes(`# ${PROJECT_NAME}`) && md.includes('## 目录') && md.includes('### 第 1 章')])

    const docx = readFileSync(fileOf('docx'))
    const docxEntries = listZipEntries(docx)
    const documentXml = extractZipEntry(docx, 'word/document.xml')?.toString('utf8') ?? ''
    checks.push(['DOCX 为合法 ZIP 且含必要部件', docxEntries.includes('[Content_Types].xml') && docxEntries.includes('word/document.xml')])
    checks.push(['DOCX 文档体包含书名与章节', documentXml.includes('<w:document') && documentXml.includes(PROJECT_NAME)])

    const epub = readFileSync(fileOf('epub'))
    const epubEntries = listZipEntries(epub)
    const mimetype = extractZipEntry(epub, 'mimetype')?.toString('utf8') ?? ''
    checks.push([
      'EPUB 含 mimetype / container / OPF / 目录',
      epubEntries.includes('mimetype') &&
        epubEntries.includes('META-INF/container.xml') &&
        epubEntries.includes('OEBPS/content.opf') &&
        epubEntries.includes('OEBPS/nav.xhtml') &&
        epubEntries.includes('OEBPS/toc.ncx')
    ])
    checks.push(['EPUB mimetype 内容正确', mimetype === 'application/epub+zip'])
    checks.push(['EPUB 按章生成 xhtml', epubEntries.filter((name) => name.startsWith('OEBPS/chapter-')).length === 2])

    // ---------- ZIP 写入器自检（往返一致性） ----------
    const roundTrip = buildZip([{ name: 'a.txt', data: '你好，世界' }, { name: 'dir/b.bin', data: Buffer.from([1, 2, 3]) }])
    checks.push([
      'ZIP 写入 / 读取往返一致',
      listZipEntries(roundTrip).join(',') === 'a.txt,dir/b.bin' &&
        extractZipEntry(roundTrip, 'a.txt')?.toString('utf8') === '你好，世界'
    ])

    for (const [name, passed] of checks) {
      console.log(`[smoke-m4] ${passed ? '✓' : '✗'} ${name}`)
    }
    const allPassed = checks.every(([, passed]) => passed)
    console.log(`[smoke-m4] result: ${allPassed ? 'M4_EXPORT_OK' : 'M4_EXPORT_FAILED'}`)
    process.exitCode = allPassed ? 0 : 1
  } catch (error) {
    console.log(`[smoke-m4] result: M4_EXPORT_FAILED (${error instanceof Error ? error.message : String(error)})`)
    process.exitCode = 1
  } finally {
    app.quit()
  }
}
