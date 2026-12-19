import { IpcChannel } from '@shared/ipc'
import type {
  BriefExpandInput,
  BriefSaveInput,
  CharacterSaveInput,
  DraftContentInput,
  DraftSaveInput,
  ExportInput,
  GenerateEvent,
  GenerateStartInput,
  InkwellApi,
  LlmRoleName,
  PipelineEvent,
  PipelineStartInput,
  ProjectCreateInput,
  ProjectUpdateInput,
  ProviderSaveInput,
  RoleRouteSaveInput,
  VolumeSaveInput,
  WizardEvent,
  WizardStartInput
} from '@shared/types'
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'

/** 渲染进程唯一可用的桥接 API：仅暴露白名单方法，不泄漏 ipcRenderer 本体 */
const api: InkwellApi = {
  project: {
    list: () => ipcRenderer.invoke(IpcChannel.projectList),
    get: (id: number) => ipcRenderer.invoke(IpcChannel.projectGet, id),
    create: (input: ProjectCreateInput) => ipcRenderer.invoke(IpcChannel.projectCreate, input),
    update: (input: ProjectUpdateInput) => ipcRenderer.invoke(IpcChannel.projectUpdate, input),
    remove: (id: number) => ipcRenderer.invoke(IpcChannel.projectRemove, id)
  },
  brief: {
    list: (projectId: number) => ipcRenderer.invoke(IpcChannel.briefList, projectId),
    save: (input: BriefSaveInput) => ipcRenderer.invoke(IpcChannel.briefSave, input),
    remove: (id: number) => ipcRenderer.invoke(IpcChannel.briefRemove, id),
    expand: (input: BriefExpandInput) => ipcRenderer.invoke(IpcChannel.briefExpand, input)
  },
  draft: {
    list: (projectId: number) => ipcRenderer.invoke(IpcChannel.draftList, projectId),
    content: (input: DraftContentInput) => ipcRenderer.invoke(IpcChannel.draftContent, input),
    save: (input: DraftSaveInput) => ipcRenderer.invoke(IpcChannel.draftSave, input),
    remove: (id: number) => ipcRenderer.invoke(IpcChannel.draftRemove, id)
  },
  export: {
    project: (input: ExportInput) => ipcRenderer.invoke(IpcChannel.exportProject, input),
    openDir: (path: string) => ipcRenderer.invoke(IpcChannel.exportOpenDir, path)
  },
  provider: {
    list: () => ipcRenderer.invoke(IpcChannel.providerList),
    save: (input: ProviderSaveInput) => ipcRenderer.invoke(IpcChannel.providerSave, input),
    remove: (id: number) => ipcRenderer.invoke(IpcChannel.providerRemove, id),
    test: (input: ProviderSaveInput) => ipcRenderer.invoke(IpcChannel.providerTest, input)
  },
  route: {
    list: () => ipcRenderer.invoke(IpcChannel.routeList),
    save: (input: RoleRouteSaveInput) => ipcRenderer.invoke(IpcChannel.routeSave, input),
    remove: (role: LlmRoleName) => ipcRenderer.invoke(IpcChannel.routeRemove, role)
  },
  usage: {
    summary: () => ipcRenderer.invoke(IpcChannel.usageSummary)
  },
  generate: {
    start: (input: GenerateStartInput) => ipcRenderer.invoke(IpcChannel.generateStart, input),
    abort: (requestId: string) => ipcRenderer.invoke(IpcChannel.generateAbort, requestId),
    onEvent: (listener: (event: GenerateEvent) => void) => {
      const handler = (_event: IpcRendererEvent, payload: GenerateEvent): void => listener(payload)
      ipcRenderer.on(IpcChannel.generateEvent, handler)
      return () => {
        ipcRenderer.removeListener(IpcChannel.generateEvent, handler)
      }
    }
  },
  wizard: {
    start: (input: WizardStartInput) => ipcRenderer.invoke(IpcChannel.wizardStart, input),
    abort: (requestId: string) => ipcRenderer.invoke(IpcChannel.wizardAbort, requestId),
    onEvent: (listener: (event: WizardEvent) => void) => {
      const handler = (_event: IpcRendererEvent, payload: WizardEvent): void => listener(payload)
      ipcRenderer.on(IpcChannel.wizardEvent, handler)
      return () => {
        ipcRenderer.removeListener(IpcChannel.wizardEvent, handler)
      }
    }
  },
  memory: {
    truthFiles: (projectId: number) => ipcRenderer.invoke(IpcChannel.memoryTruthFiles, projectId),
    rebuild: (projectId: number) => ipcRenderer.invoke(IpcChannel.memoryRebuild, projectId)
  },
  pipeline: {
    start: (input: PipelineStartInput) => ipcRenderer.invoke(IpcChannel.pipelineStart, input),
    abort: (requestId: string) => ipcRenderer.invoke(IpcChannel.pipelineAbort, requestId),
    pause: (requestId: string) => ipcRenderer.invoke(IpcChannel.pipelinePause, requestId),
    resume: (requestId: string, projectId: number) =>
      ipcRenderer.invoke(IpcChannel.pipelineResume, { requestId, projectId }),
    steer: (requestId: string, guidance: string) =>
      ipcRenderer.invoke(IpcChannel.pipelineSteer, { requestId, guidance }),
    skip: (requestId: string) => ipcRenderer.invoke(IpcChannel.pipelineSkip, requestId),
    accept: (requestId: string) => ipcRenderer.invoke(IpcChannel.pipelineAccept, requestId),
    reject: (requestId: string) => ipcRenderer.invoke(IpcChannel.pipelineReject, requestId),
    latest: (projectId: number) => ipcRenderer.invoke(IpcChannel.pipelineLatest, projectId),
    discard: (projectId: number) => ipcRenderer.invoke(IpcChannel.pipelineDiscard, projectId),
    onEvent: (listener: (event: PipelineEvent) => void) => {
      const handler = (_event: IpcRendererEvent, payload: PipelineEvent): void => listener(payload)
      ipcRenderer.on(IpcChannel.pipelineEvent, handler)
      return () => {
        ipcRenderer.removeListener(IpcChannel.pipelineEvent, handler)
      }
    }
  },
  library: {
    bootstrap: () => ipcRenderer.invoke(IpcChannel.libraryBootstrap)
  },
  volume: {
    list: (projectId: number) => ipcRenderer.invoke(IpcChannel.volumeList, projectId),
    save: (input: VolumeSaveInput) => ipcRenderer.invoke(IpcChannel.volumeSave, input),
    remove: (id: number) => ipcRenderer.invoke(IpcChannel.volumeRemove, id)
  },
  character: {
    list: (projectId: number) => ipcRenderer.invoke(IpcChannel.characterList, projectId),
    save: (input: CharacterSaveInput) => ipcRenderer.invoke(IpcChannel.characterSave, input),
    remove: (id: number) => ipcRenderer.invoke(IpcChannel.characterRemove, id)
  },
  /** M13：UI 偏好持久化 */
  pref: {
    all: () => ipcRenderer.invoke(IpcChannel.prefAll),
    set: (input: { key: string; value: string }) => ipcRenderer.invoke(IpcChannel.prefSet, input),
    remove: (key: string) => ipcRenderer.invoke(IpcChannel.prefRemove, { key }),
    reset: () => ipcRenderer.invoke(IpcChannel.prefReset)
  }
}

contextBridge.exposeInMainWorld('inkwell', api)
