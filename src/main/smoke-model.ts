import { createServer } from 'node:http'
import { app } from 'electron'
import { createProject, deleteProject, listProjects, saveBrief } from './db/repositories'
import { getRawSqlite } from './db/client'
import { createOpenAiCompatibleProvider } from './providers/openai-compatible'
import { deleteProvider, listProviders, saveProvider } from './providers/store'
import { ALL_ROLES, deleteRoute, listRoutes, resolveTargets, saveRoute } from './llm/route'
import { runGeneration } from './llm/generate'
import { getUsageSummary } from './llm/usage'

/**
 * M19 模型接入自检：`electron . --smoke-model`
 *
 * 覆盖：官方端点 CRUD（密钥留空不覆盖）、自定义反代风险确认字段、
 * 健康检查成功 / 失败（假端点按模型名返回 500）、角色路由 CRUD（仅 architect/writer/extractor，
 * 旧库 reviewer 行被过滤、未配置角色回落默认端点）、用量记账（生成一次后 llm_call 有记录）。
 * 无需任何真实 API Key。由旧 smoke-llm 之外的模型接入面收敛而来。
 */
const PROJECT_NAME = '__inkwell_smoke_model__'

interface MockState {
  requests: string[]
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
      state.requests.push(body)

      if (body.includes('"model":"bad-model"')) {
        res.writeHead(500, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'mock 500' } }))
        return
      }

      let stream = true
      try {
        const parsed = JSON.parse(body) as { stream?: boolean }
        if (parsed.stream === false) stream = false
      } catch {
        // 保持默认流式
      }

      if (!stream) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            id: 'mock-health',
            choices: [{ message: { content: '连接正常' } }],
            usage: { prompt_tokens: 5, completion_tokens: 2 }
          })
        )
        return
      }

      // 一次写完并关闭连接，避免 keep-alive 复用旧连接偶发挂起
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'close'
      })
      const text = '夜色如墨，山道上一人一剑。'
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

function cleanRoutes(): void {
  for (const role of ALL_ROLES) deleteRoute(role)
  // 旧库可能残留的已删除角色行：从底层表清理，避免影响「旧行被过滤」之外的状态
  try {
    getRawSqlite().prepare("DELETE FROM role_route WHERE role IN ('reviewer', 'embedder')").run()
  } catch {
    // 表可能尚未创建时忽略
  }
}

export async function runSmokeModel(): Promise<void> {
  const state: MockState = { requests: [] }
  const mock = await startMockServer(state)
  const checks: Array<[string, boolean]> = []
  const signal = new AbortController().signal

  try {
    for (const existing of listProviders()) deleteProvider(existing.id)
    cleanRoutes()
    const stale = listProjects().find((item) => item.name === PROJECT_NAME)
    if (stale) deleteProject(stale.id)
    const usageBefore = getUsageSummary().totalCalls

    /* ------------------------------ 1. 官方端点 CRUD ------------------------------ */
    const official = saveProvider({
      kind: 'openai-compatible',
      name: '模型测试端点',
      baseUrl: mock.baseUrl,
      model: 'mock-model',
      apiKey: 'sk-model-test',
      enabled: true
    })
    const afterCreate = listProviders()
    checks.push([
      '新建官方端点：列表可见、已启用、已保存密钥',
      afterCreate.length === 1 &&
        afterCreate[0].id === official.id &&
        afterCreate[0].enabled &&
        afterCreate[0].hasApiKey
    ])

    const updated = saveProvider({
      id: official.id,
      kind: 'openai-compatible',
      name: '模型测试端点（改）',
      baseUrl: mock.baseUrl,
      model: 'mock-model-v2',
      enabled: true
    })
    checks.push([
      '编辑端点：字段更新且密钥留空不覆盖',
      updated.name === '模型测试端点（改）' && updated.model === 'mock-model-v2' && updated.hasApiKey
    ])

    /* ------------------------------ 2. 自定义反代 + 删除 ------------------------------ */
    const proxy = saveProvider({
      kind: 'custom-reverse-proxy',
      name: '反代测试',
      baseUrl: mock.baseUrl,
      model: 'proxy-model',
      apiKey: 'sk-proxy',
      enabled: false,
      riskAccepted: true,
      rateLimitPerMin: 6
    })
    checks.push([
      '新建自定义反代：类型 / 风险确认 / 限速落库',
      proxy.kind === 'custom-reverse-proxy' && proxy.riskAccepted && proxy.rateLimitPerMin === 6 && listProviders().length === 2
    ])
    deleteProvider(proxy.id)
    checks.push(['删除端点后列表恢复', listProviders().length === 1 && listProviders()[0].id === official.id])

    /* ------------------------------ 3. 健康检查（成功 / HTTP 500） ------------------------------ */
    const goodProvider = createOpenAiCompatibleProvider({
      id: 'probe-ok',
      baseUrl: mock.baseUrl,
      apiKey: 'sk-model-test',
      model: 'mock-model'
    })
    const goodResult = await goodProvider.health()
    checks.push(['健康检查：mock 端点返回 ok', goodResult.ok === true && goodResult.latencyMs >= 0])

    const badProvider = createOpenAiCompatibleProvider({
      id: 'probe-bad',
      baseUrl: mock.baseUrl,
      apiKey: 'sk-model-test',
      model: 'bad-model'
    })
    const badResult = await badProvider.health()
    checks.push([
      '健康检查：HTTP 500 如实报失败',
      badResult.ok === false && badResult.message.includes('500')
    ])

    /* ------------------------------ 4. 角色路由 CRUD / 旧角色过滤 / 默认回落 ------------------------------ */
    const architect = saveRoute({
      role: 'architect',
      providerId: official.id,
      model: 'mock-arch',
      maxConcurrency: 3,
      fallbackChain: []
    })
    saveRoute({ role: 'writer', providerId: official.id, model: 'mock-writer', maxConcurrency: 2 })
    checks.push([
      '保存三角色路由（架构师 / 写作）',
      architect.role === 'architect' && architect.model === 'mock-arch' && architect.maxConcurrency === 3 && listRoutes().length === 2
    ])

    // 模拟旧库残留的 reviewer 行：读取时按白名单过滤
    getRawSqlite()
      .prepare(
        "INSERT OR IGNORE INTO role_route (role, provider_id, model, fallback_chain, max_concurrency, updated_at) VALUES ('reviewer', ?, '', '[]', 2, ?)"
      )
      .run(official.id, Date.now())
    const visibleRoutes = listRoutes()
    checks.push([
      '旧库 reviewer 路由行被过滤（不暴露也不报错）',
      visibleRoutes.length === 2 && visibleRoutes.every((item) => ALL_ROLES.includes(item.role))
    ])

    const writerTargets = resolveTargets('writer')
    checks.push([
      '已配置角色按路由取端点与模型',
      writerTargets.length === 1 && writerTargets[0].providerId === official.id && writerTargets[0].model === 'mock-writer'
    ])
    const extractorTargets = resolveTargets('extractor')
    checks.push([
      '未配置角色回落第一个启用的端点',
      extractorTargets.length === 1 &&
        extractorTargets[0].providerId === official.id &&
        extractorTargets[0].model === 'mock-model-v2'
    ])

    const reSaved = saveRoute({ role: 'architect', providerId: official.id, model: 'mock-arch-v2', maxConcurrency: 2 })
    checks.push([
      '同角色再次保存为更新而非新增',
      reSaved.role === 'architect' &&
        listRoutes().find((item) => item.role === 'architect')?.model === 'mock-arch-v2' &&
        listRoutes().length === 2
    ])
    deleteRoute('architect')
    checks.push(['删除路由后回到默认', !listRoutes().some((item) => item.role === 'architect') && listRoutes().length === 1])

    /* ------------------------------ 5. 用量记账（一次真实生成链路 → writer 记账） ------------------------------ */
    const project = createProject({
      name: PROJECT_NAME,
      genre: '仙侠',
      totalChapters: 1,
      premise: '用于模型接入自检的一句话'
    })
    saveBrief({
      projectId: project.id,
      chapterNo: 1,
      title: '测试章',
      purpose: '验证写作路由与用量记账',
      keyEvents: '夜行',
      characters: ['林川'],
      sceneBeats: ['起', '承'],
      suspenseHook: '剑鸣'
    })
    const draft = await runGeneration({
      input: { requestId: 'smoke-model-gen', projectId: project.id, chapterNo: 1, mode: 'draft' },
      signal,
      onDelta: () => undefined
    })
    checks.push(['按写作路由完成一次流式生成', draft.content.includes('夜色如墨') && draft.version === 1])

    const summary = getUsageSummary()
    checks.push([
      '用量汇总记录了本次 writer 调用（成功）',
      summary.totalCalls >= usageBefore + 1 &&
        summary.byRole.some((row) => row.role === 'writer' && row.calls >= 1) &&
        summary.recent.some((row) => row.role === 'writer' && row.success)
    ])

    /* ------------------------------ 清理 ------------------------------ */
    for (const role of ALL_ROLES) deleteRoute(role)
    try {
      getRawSqlite().prepare("DELETE FROM role_route WHERE role IN ('reviewer', 'embedder')").run()
    } catch {
      // 忽略
    }
    deleteProject(project.id)
    for (const existing of listProviders()) deleteProvider(existing.id)

    for (const [name, passed] of checks) {
      console.log(`[smoke-model] ${passed ? '✓' : '✗'} ${name}`)
    }
    const allPassed = checks.every(([, passed]) => passed)
    console.log(`[smoke-model] result: ${allPassed ? 'MODEL_SMOKE_OK' : 'MODEL_SMOKE_FAILED'}`)
    process.exitCode = allPassed ? 0 : 1
  } catch (error) {
    console.log(`[smoke-model] result: MODEL_SMOKE_FAILED (${error instanceof Error ? error.message : String(error)})`)
    process.exitCode = 1
  } finally {
    await mock.close()
    app.quit()
  }
}
