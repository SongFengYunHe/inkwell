import type {
  BriefSaveInput,
  BriefSuggestion,
  ChapterBrief,
  ChapterDraft,
  ChapterDraftSummary,
  DraftSaveInput,
  GenerateEvent,
  GenerationMode,
  Project,
  ProjectCreateInput,
  ProjectUpdateInput,
  Provider,
  ProviderSaveInput,
  ProviderTestResult,
  WizardEvent,
  WizardProgress,
  BriefExpandInput,
  LlmRoleName,
  RoleRoute,
  RoleRouteSaveInput,
  UsageSummary,
  ExportFormat,
  ExportResult,
  PipelineEvent,
  PipelineRun,
  TruthFiles
} from '@shared/types'
import { create } from 'zustand'

export type View = 'bookshelf' | 'workspace' | 'model' | 'settings'

export type Theme = 'light' | 'dark'

const THEME_KEY = 'inkwell.theme'

/** 首次启动时跟随系统偏好，之后以用户选择为准 */
function initialTheme(): Theme {
  const saved = localStorage.getItem(THEME_KEY)
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

interface GeneratingState {
  requestId: string
  chapterNo: number
  mode: GenerationMode
}

interface WizardState {
  requestId: string
  progress: WizardProgress | null
}

interface PipelineState {
  requestId: string
  run: PipelineRun | null
  message: string
}

interface AppState {
  view: View
  projects: Project[]
  activeProjectId: number | null
  briefs: ChapterBrief[]
  /** R10：正文列表只保存摘要（不含 content） */
  drafts: ChapterDraftSummary[]
  /** R10：当前章当前版按需加载的正文 */
  currentDraft: ChapterDraft | null
  /** R4：未保存的编辑按「章:版本」缓存，切章 / 切版本不再丢稿 */
  draftBuffers: Record<string, string>
  providers: Provider[]
  routes: RoleRoute[]
  usage: UsageSummary | null
  currentChapterNo: number
  loading: boolean
  error: string | null

  generating: GeneratingState | null
  /** 流式生成过程中已到达的文本 */
  streamText: string
  /** 生成收尾提示（如「已停止生成」） */
  notice: string | null

  wizard: WizardState | null
  wizardNotice: string | null

  /** M3：连写队列运行时状态 */
  pipeline: PipelineState | null
  pipelineNotice: string | null
  /** M3：项目最近一次连写任务（用于「继续连写」） */
  lastRun: PipelineRun | null
  /** M3：七个真相文件 */
  truth: TruthFiles | null
  /** M4：最近一次导出结果 */
  exportResult: ExportResult | null
  /** M5：深浅主题 */
  theme: Theme

  setTheme: (theme: Theme) => void
  toggleTheme: () => void

  setView: (view: View) => void
  clearError: () => void
  clearNotice: () => void

  loadProjects: () => Promise<void>
  /** M18：generate=false 时即使填了一句话灵感也不自动启动 AI 向导 */
  createProject: (input: ProjectCreateInput & { style?: string; generate?: boolean }) => Promise<void>
  removeProject: (id: number) => Promise<void>
  openProject: (id: number) => Promise<void>
  backToBookshelf: () => void
  updateProject: (input: ProjectUpdateInput) => Promise<void>

  saveBrief: (input: BriefSaveInput) => Promise<void>
  removeBrief: (id: number) => Promise<void>
  /** M17：删除整章（细纲 + 该章所有正文版本），然后回到最近的可用章节 */
  removeChapter: (chapterNo: number) => Promise<void>
  expandBrief: (input: BriefExpandInput) => Promise<BriefSuggestion | null>
  saveDraft: (input: DraftSaveInput) => Promise<void>
  /** R10：按章按需加载正文 */
  loadDraftContent: (projectId: number, chapterNo: number, version?: number) => Promise<void>
  /** R4：记录未保存的编辑（key = 章:版本） */
  setDraftBuffer: (key: string, content: string) => void
  removeDraft: (id: number) => Promise<void>

  setCurrentChapter: (chapterNo: number) => void
  reloadBriefs: () => Promise<void>
  reloadDrafts: () => Promise<void>

  loadProviders: () => Promise<void>
  saveProvider: (input: ProviderSaveInput) => Promise<void>
  removeProvider: (id: number) => Promise<void>
  testProvider: (input: ProviderSaveInput) => Promise<ProviderTestResult | null>

  loadRoutes: () => Promise<void>
  saveRoute: (input: RoleRouteSaveInput) => Promise<void>
  removeRoute: (role: LlmRoleName) => Promise<void>
  loadUsage: () => Promise<void>

  generate: (mode: GenerationMode) => Promise<void>
  abortGeneration: () => Promise<void>
  handleGenerateEvent: (event: GenerateEvent) => void

  startWizard: (projectId?: number) => Promise<void>
  abortWizard: () => Promise<void>
  handleWizardEvent: (event: WizardEvent) => void
  clearWizardNotice: () => void

  /* ------------------------------ M3：连写与记忆 ------------------------------ */
  startPipeline: (options?: { fromCh?: number; toCh?: number; requireAccept?: boolean }) => Promise<void>
  resumePipeline: () => Promise<void>
  pausePipeline: () => Promise<void>
  abortPipeline: () => Promise<void>
  skipPipeline: () => Promise<void>
  acceptPipeline: () => Promise<void>
  rejectPipeline: () => Promise<void>
  steerPipeline: (guidance: string) => Promise<void>
  /** M17：放弃断点，不再提示「继续 / 放弃」 */
  discardPipelineRun: () => Promise<void>
  handlePipelineEvent: (event: PipelineEvent) => void
  clearPipelineNotice: () => void
  loadLastRun: () => Promise<void>

  loadTruthFiles: () => Promise<void>
  rebuildMemory: () => Promise<void>

  /* ----------------------------- M4：导出 ----------------------------- */
  runExport: (formats: ExportFormat[]) => Promise<void>
  openExportDir: (path: string) => Promise<void>
  clearExportResult: () => void

  /* ----------------------------- M13 / M17：UI 偏好 ----------------------------- */
  /** 来自 ui_pref 表的键值偏好（工作区 Binder 宽度 / 折叠态 / 章节 Tab 等） */
  prefs: Record<string, string>
  /** 偏好是否已从库中读过一次（工作区据此决定何时恢复布局，避免用空值覆盖记忆） */
  prefsLoaded: boolean
  loadPrefs: () => Promise<void>
  /** 乐观更新 + 后台落库；失败不打断界面（偏好丢了也只是回到默认布局） */
  setPref: (key: string, value: string) => void
  /** 重置 UI 偏好（回到默认布局） */
  resetPrefs: () => Promise<void>
}

/** 统一收敛错误信息，避免每个动作各写一遍 try/catch */
async function guard<T>(set: (partial: Partial<AppState>) => void, fn: () => Promise<T>): Promise<T | undefined> {
  try {
    set({ loading: true, error: null })
    return await fn()
  } catch (err) {
    set({ error: err instanceof Error ? err.message : String(err) })
    return undefined
  } finally {
    set({ loading: false })
  }
}

/**
 * 与 guard 同类，但用于返回 void 的写操作：
 * 返回 boolean 而不是 T | undefined，避免「成功也是 undefined」无法区分成败，
 * 从而防止删除失败却弹出成功提示。
 */
async function guardOk(
  set: (partial: Partial<AppState>) => void,
  fn: () => Promise<unknown>
): Promise<boolean> {
  try {
    set({ loading: true, error: null })
    await fn()
    return true
  } catch (err) {
    set({ error: err instanceof Error ? err.message : String(err) })
    return false
  } finally {
    set({ loading: false })
  }
}

/** 不依赖 crypto.randomUUID，避免 file:// 下的可用性差异 */
function makeRequestId(): string {
  return `gen-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export const useAppStore = create<AppState>((set, get) => ({
  view: 'bookshelf',
  projects: [],
  activeProjectId: null,
  briefs: [],
  drafts: [],
  currentDraft: null,
  draftBuffers: {},
  providers: [],
  routes: [],
  usage: null,
  currentChapterNo: 1,
  loading: false,
  error: null,
  generating: null,
  streamText: '',
  notice: null,
  wizard: null,
  wizardNotice: null,
  pipeline: null,
  pipelineNotice: null,
  lastRun: null,
  truth: null,
  exportResult: null,
  theme: initialTheme(),
  prefs: {},
  prefsLoaded: false,

  setTheme: (theme) => {
    localStorage.setItem(THEME_KEY, theme)
    set({ theme })
  },
  toggleTheme: () => {
    const theme: Theme = get().theme === 'dark' ? 'light' : 'dark'
    localStorage.setItem(THEME_KEY, theme)
    set({ theme })
  },

  setView: (view) => set({ view }),
  clearError: () => set({ error: null }),
  clearNotice: () => set({ notice: null }),

  loadProjects: async () => {
    const projects = await guard(set, () => window.inkwell.project.list())
    if (projects) set({ projects })
  },

  createProject: async (input) => {
    const { style, generate, ...create } = input
    const created = await guard(set, () => window.inkwell.project.create(create))
    if (!created) return
    if (style?.trim()) {
      const updated = await guard(set, () => window.inkwell.project.update({ id: created.id, style: style.trim() }))
      if (updated) created.style = updated.style
    }
    set({ projects: [created, ...get().projects] })
    await get().openProject(created.id)
    // 填了灵感且未取消勾选时，立刻让 AI 出设定、大纲与细纲（计划书 §8.1）
    if (created.premise.trim() && generate !== false) await get().startWizard(created.id)
  },

  removeProject: async (id) => {
    const target = get().projects.find((item) => item.id === id)
    const ok = await guardOk(set, () => window.inkwell.project.remove(id))
    if (!ok) return
    if (get().activeProjectId === id) set({ activeProjectId: null, briefs: [], drafts: [] })
    await get().loadProjects()
    if (target) set({ notice: `已删除项目「${target.name}」` })
  },

  openProject: async (id) => {
    set({
      view: 'workspace',
      activeProjectId: id,
      currentChapterNo: 1,
      streamText: '',
      notice: null,
      wizardNotice: null,
      pipelineNotice: null,
      truth: null,
      exportResult: null
    })
    await Promise.all([get().reloadBriefs(), get().reloadDrafts()])
    void get().loadLastRun()
    void get().loadTruthFiles()
  },

  backToBookshelf: () => set({ view: 'bookshelf', streamText: '', notice: null }),

  updateProject: async (input) => {
    const updated = await guard(set, () => window.inkwell.project.update(input))
    if (!updated) return
    set({ projects: get().projects.map((item) => (item.id === updated.id ? updated : item)) })
  },

  saveBrief: async (input) => {
    const saved = await guard(set, () => window.inkwell.brief.save(input))
    if (!saved) return
    await get().reloadBriefs()
  },

  removeBrief: async (id) => {
    const target = get().briefs.find((item) => item.id === id)
    const ok = await guardOk(set, () => window.inkwell.brief.remove(id))
    if (!ok) return
    await get().reloadBriefs()
    await get().reloadDrafts()
    if (target) set({ notice: `已删除第 ${target.chapterNo} 章细纲` })
  },

  removeChapter: async (chapterNo) => {
    const { activeProjectId, briefs, drafts, currentChapterNo } = get()
    if (activeProjectId === null) return
    const brief = briefs.find((item) => item.chapterNo === chapterNo) ?? null
    const chapterDrafts = drafts.filter((item) => item.chapterNo === chapterNo)
    if (!brief && chapterDrafts.length === 0) {
      // 只是尚未落库的新建章：直接从当前选择移走
      const rest = new Set<number>()
      briefs.forEach((item) => rest.add(item.chapterNo))
      drafts.forEach((item) => rest.add(item.chapterNo))
      rest.delete(chapterNo)
      const next = [...rest].sort((a, b) => a - b).find((no) => no > chapterNo) ?? [...rest].sort((a, b) => a - b).pop() ?? 1
      if (currentChapterNo === chapterNo) get().setCurrentChapter(next)
      return
    }

    const ok = await guardOk(set, async () => {
      if (brief) {
        // 后端 deleteBrief 会同时软删该章全部正文版本
        await window.inkwell.brief.remove(brief.id)
      } else {
        for (const item of chapterDrafts) await window.inkwell.draft.remove(item.id)
      }
    })
    if (!ok) return
    await Promise.all([get().reloadBriefs(), get().reloadDrafts()])
    if (currentChapterNo === chapterNo) {
      const rest = new Set<number>()
      get().briefs.forEach((item) => rest.add(item.chapterNo))
      get().drafts.forEach((item) => rest.add(item.chapterNo))
      const sorted = [...rest].sort((a, b) => a - b)
      const next = sorted.find((no) => no > chapterNo) ?? sorted[sorted.length - 1] ?? 1
      get().setCurrentChapter(next)
    }
    set({ notice: `已删除第 ${chapterNo} 章` })
  },

  expandBrief: async (input) => {
    const suggestion = await guard(set, () => window.inkwell.brief.expand(input))
    return suggestion ?? null
  },

  saveDraft: async (input) => {
    const saved = await guard(set, () => window.inkwell.draft.save(input))
    if (!saved) return
    set({ currentDraft: saved })
    // 先刷新列表再清理暂存键：首版保存（无版本 → v1）时避免「正文列表还没有该章」造成一帧空稿；
    // 仅当暂存与已落盘内容一致时才删，保留保存期间新输入的字符。
    await get().reloadDrafts()
    const buffers = { ...get().draftBuffers }
    const versionKey = `${saved.chapterNo}:${saved.version}`
    const newKey = `${saved.chapterNo}:0`
    if (buffers[versionKey] === saved.content) delete buffers[versionKey]
    if (buffers[newKey] === saved.content) delete buffers[newKey]
    set({ draftBuffers: buffers })
  },

  /** R10：按章按需拉取正文 */
  loadDraftContent: async (projectId, chapterNo, version) => {
    const draft = await guard(set, () => window.inkwell.draft.content({ projectId, chapterNo, version }))
    set({ currentDraft: draft ?? null })
  },

  /** R4：记录未保存的编辑 */
  setDraftBuffer: (key, content) => {
    set({ draftBuffers: { ...get().draftBuffers, [key]: content } })
  },

  removeDraft: async (id) => {
    const target = get().drafts.find((item) => item.id === id)
    const ok = await guardOk(set, () => window.inkwell.draft.remove(id))
    if (!ok) return
    await get().reloadDrafts()
    if (target) set({ notice: `已删除第 ${target.chapterNo} 章 v${target.version}` })
  },

  setCurrentChapter: (chapterNo) => set({ currentChapterNo: chapterNo }),

  reloadBriefs: async () => {
    const projectId = get().activeProjectId
    if (projectId === null) {
      set({ briefs: [] })
      return
    }
    const briefs = await guard(set, () => window.inkwell.brief.list(projectId))
    if (briefs) set({ briefs })
  },

  reloadDrafts: async () => {
    const projectId = get().activeProjectId
    if (projectId === null) {
      set({ drafts: [] })
      return
    }
    const drafts = await guard(set, () => window.inkwell.draft.list(projectId))
    if (!drafts) return
    set({ drafts })
    // R10：列表里没有正文了，当前章的正文要单独拉一次（切项目 / 重新载入后仍能编辑）
    const chapterNo = get().currentChapterNo
    if (drafts.some((item) => item.chapterNo === chapterNo)) {
      await get().loadDraftContent(projectId, chapterNo)
    } else {
      set({ currentDraft: null })
    }
  },

  loadProviders: async () => {
    const providers = await guard(set, () => window.inkwell.provider.list())
    if (providers) set({ providers })
  },

  saveProvider: async (input) => {
    const saved = await guard(set, () => window.inkwell.provider.save(input))
    if (!saved) return
    await get().loadProviders()
  },

  removeProvider: async (id) => {
    await guard(set, () => window.inkwell.provider.remove(id))
    await get().loadProviders()
  },

  testProvider: async (input) => {
    const result = await guard(set, () => window.inkwell.provider.test(input))
    return result ?? null
  },

  loadRoutes: async () => {
    const routes = await guard(set, () => window.inkwell.route.list())
    if (routes) set({ routes })
  },

  saveRoute: async (input) => {
    const saved = await guard(set, () => window.inkwell.route.save(input))
    if (!saved) return
    await get().loadRoutes()
  },

  removeRoute: async (role) => {
    await guard(set, () => window.inkwell.route.remove(role))
    await get().loadRoutes()
  },

  loadUsage: async () => {
    const summary = await guard(set, () => window.inkwell.usage.summary())
    if (summary) set({ usage: summary })
  },

  generate: async (mode) => {
    const { activeProjectId, currentChapterNo } = get()
    if (activeProjectId === null || get().generating) return

    const requestId = makeRequestId()
    set({
      generating: { requestId, chapterNo: currentChapterNo, mode },
      streamText: '',
      error: null,
      notice: null
    })

    try {
      await window.inkwell.generate.start({
        requestId,
        projectId: activeProjectId,
        chapterNo: currentChapterNo,
        mode
      })
    } catch (err) {
      set({
        generating: null,
        streamText: '',
        error: err instanceof Error ? err.message : String(err)
      })
    }
  },

  abortGeneration: async () => {
    const generating = get().generating
    if (!generating) return
    await window.inkwell.generate.abort(generating.requestId)
  },

  handleGenerateEvent: (event) => {
    const generating = get().generating
    if (!generating || generating.requestId !== event.requestId) return

    if (event.type === 'delta') {
      set({ streamText: get().streamText + event.text })
      return
    }

    if (event.type === 'done') {
      set({ generating: null, streamText: '', notice: '已生成并保存为新版本' })
      void get().reloadDrafts()
      return
    }

    set({ generating: null, streamText: '', notice: event.message })
  },

  startWizard: async (projectId) => {
    const target = projectId ?? get().activeProjectId
    if (target === null || get().wizard) return

    const requestId = makeRequestId()
    set({ wizard: { requestId, progress: null }, wizardNotice: null, error: null })
    try {
      await window.inkwell.wizard.start({ requestId, projectId: target })
    } catch (err) {
      set({ wizard: null, error: err instanceof Error ? err.message : String(err) })
    }
  },

  abortWizard: async () => {
    const wizard = get().wizard
    if (!wizard) return
    await window.inkwell.wizard.abort(wizard.requestId)
  },

  handleWizardEvent: (event) => {
    const wizard = get().wizard
    if (!wizard || wizard.requestId !== event.requestId) return

    if (event.type === 'progress') {
      set({ wizard: { ...wizard, progress: event.progress } })
      return
    }

    if (event.type === 'done') {
      set({ wizard: null, wizardNotice: `已完成：设定与大纲，并补齐 ${event.briefsCreated} 章细纲` })
      void get().loadProjects()
      void get().reloadBriefs()
      void get().reloadDrafts()
      return
    }

    if (event.message === '已停止') {
      set({ wizard: null, wizardNotice: '已停止生成' })
      return
    }
    set({ wizard: null, error: event.message })
  },

  clearWizardNotice: () => set({ wizardNotice: null }),

  /* ------------------------------ M3：连写与记忆 ------------------------------ */

  startPipeline: async (options) => {
    const projectId = get().activeProjectId
    if (projectId === null || get().pipeline) return
    const requestId = makeRequestId()
    set({
      pipeline: { requestId, run: null, message: '正在启动连写…' },
      pipelineNotice: null,
      error: null
    })
    try {
      await window.inkwell.pipeline.start({ requestId, projectId, ...options })
    } catch (err) {
      set({ pipeline: null, error: err instanceof Error ? err.message : String(err) })
    }
  },

  resumePipeline: async () => {
    const projectId = get().activeProjectId
    if (projectId === null || get().pipeline) return
    const requestId = makeRequestId()
    set({ pipeline: { requestId, run: null, message: '正在从断点继续…' }, pipelineNotice: null, error: null })
    try {
      await window.inkwell.pipeline.resume(requestId, projectId)
    } catch (err) {
      set({ pipeline: null, error: err instanceof Error ? err.message : String(err) })
    }
  },

  pausePipeline: async () => {
    const pipeline = get().pipeline
    if (!pipeline) return
    await window.inkwell.pipeline.pause(pipeline.requestId)
  },

  abortPipeline: async () => {
    const pipeline = get().pipeline
    if (!pipeline) return
    await window.inkwell.pipeline.abort(pipeline.requestId)
  },

  skipPipeline: async () => {
    const pipeline = get().pipeline
    if (!pipeline) return
    await window.inkwell.pipeline.skip(pipeline.requestId)
  },

  acceptPipeline: async () => {
    const pipeline = get().pipeline
    if (!pipeline) return
    await window.inkwell.pipeline.accept(pipeline.requestId)
  },

  rejectPipeline: async () => {
    const pipeline = get().pipeline
    if (!pipeline) return
    await window.inkwell.pipeline.reject(pipeline.requestId)
  },

  steerPipeline: async (guidance) => {
    const pipeline = get().pipeline
    if (!pipeline) return
    await window.inkwell.pipeline.steer(pipeline.requestId, guidance)
    set({ pipelineNotice: '已注入本章要求，将从下一章起生效' })
  },

  discardPipelineRun: async () => {
    const projectId = get().activeProjectId
    if (projectId === null) return
    await guardOk(set, () => window.inkwell.pipeline.discard(projectId))
    set({ lastRun: null, pipelineNotice: null })
  },

  handlePipelineEvent: (event) => {
    const pipeline = get().pipeline
    if (!pipeline || pipeline.requestId !== event.requestId) return

    if (event.type === 'progress') {
      // M17：暂停后主进程不会再发 done/error —— 把运行态收成「可续跑断点」，
      // 由底部条的「继续 / 放弃」接管，而不是一直占着连写状态条。
      if (event.run?.status === 'paused') {
        set({ pipeline: null, lastRun: event.run, pipelineNotice: event.message })
        return
      }
      set({ pipeline: { requestId: event.requestId, run: event.run, message: event.message } })
      return
    }

    if (event.type === 'chapter_done') {
      set({ pipeline: { requestId: event.requestId, run: event.run, message: `第 ${event.chapterNo} 章已完成` } })
      void get().reloadDrafts()
      void get().loadTruthFiles()
      return
    }

    if (event.type === 'awaiting_accept') {
      set({
        pipeline: { requestId: event.requestId, run: event.run, message: `第 ${event.chapterNo} 章等待你的确认` },
        currentChapterNo: event.chapterNo
      })
      void get().reloadDrafts()
      void get().loadTruthFiles()
      return
    }

    if (event.type === 'done') {
      set({
        pipeline: null,
        lastRun: event.run,
        pipelineNotice: `连写完成：本次新写 ${event.written} 章`
      })
      void get().loadProjects()
      void get().reloadBriefs()
      void get().reloadDrafts()
      void get().loadTruthFiles()
      return
    }

    // error
    set({ pipeline: null, lastRun: event.run, pipelineNotice: event.message })
    void get().loadLastRun()
    void get().reloadDrafts()
  },

  clearPipelineNotice: () => set({ pipelineNotice: null }),

  loadLastRun: async () => {
    const projectId = get().activeProjectId
    if (projectId === null) {
      set({ lastRun: null })
      return
    }
    const run = await guard(set, () => window.inkwell.pipeline.latest(projectId))
    set({ lastRun: run ?? null })
  },

  loadTruthFiles: async () => {
    const projectId = get().activeProjectId
    if (projectId === null) {
      set({ truth: null })
      return
    }
    const truth = await guard(set, () => window.inkwell.memory.truthFiles(projectId))
    if (truth) set({ truth })
  },

  rebuildMemory: async () => {
    const projectId = get().activeProjectId
    if (projectId === null) return
    const result = await guard(set, () => window.inkwell.memory.rebuild(projectId))
    if (result) {
      set({ pipelineNotice: `已从正文重建 ${result.chapters} 章的记忆` })
      await get().loadTruthFiles()
    }
  },

  /* ----------------------------- M4：导出 ----------------------------- */

  runExport: async (formats) => {
    const projectId = get().activeProjectId
    if (projectId === null || formats.length === 0) return
    const result = await guard(set, () => window.inkwell.export.project({ projectId, formats }))
    if (result) set({ exportResult: result })
  },

  openExportDir: async (path) => {
    await window.inkwell.export.openDir(path)
  },

  clearExportResult: () => set({ exportResult: null }),

  /* ----------------------------- M13：UI 偏好与习惯画像 ----------------------------- */

  loadPrefs: async () => {
    // 无库 / 旧库时静默回落到默认布局，不在启动时打扰用户
    try {
      set({ prefs: await window.inkwell.pref.all(), prefsLoaded: true })
    } catch {
      set({ prefs: {}, prefsLoaded: true })
    }
  },

  setPref: (key, value) => {
    set({ prefs: { ...get().prefs, [key]: value } })
    void window.inkwell.pref.set({ key, value }).catch(() => {
      /* 偏好落库失败不打断写作：下次启动回落到默认布局即可 */
    })
  },

  resetPrefs: async () => {
    const ok = await guardOk(set, () => window.inkwell.pref.reset())
    if (ok) set({ prefs: {} })
  }
}))
