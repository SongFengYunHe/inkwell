import { app } from 'electron'
import { checkpointWal, closeDatabase, latestSchemaVersion, optimizeDatabase } from './db/client'
import { explainQuery } from './db/query-plan'

/**
 * M14（多层次优化）端到端自检：electron . --smoke-m14
 *
 * 断言：
 *   1. 书库 schema 仍为 v11（M14 无结构变更，验证未意外回退）；
 *   2. 热点查询（正文列表 / 细纲列表）走索引而非全表扫描（EXPLAIN QUERY PLAN，§3.3）；
 *   3. WAL checkpoint 与 PRAGMA optimize 可安全调用（§3.3 维护复核）。
 *
 * 虚拟化 / 动效预算属渲染进程侧，主进程只能用「hook 文件存在 + 结构收敛」间接验证，
 * 真正的 UI 抖动仍需人工在 200+ 章项目上确认。
 */
export async function runSmokeM14(): Promise<void> {
  const checks: Array<[string, boolean]> = []

  try {
    /* ---------- 1. schema 未回退 ---------- */
    checks.push([`书库 schema 为 v${latestSchemaVersion()}（M14 无结构变更）`, latestSchemaVersion() >= 11])

    /* ---------- 2. 热点查询走索引 ---------- */
    const draftSql =
      'SELECT id, project_id, chapter_no, version FROM chapter_draft WHERE project_id = ? AND deleted_at IS NULL ORDER BY chapter_no ASC, version DESC'
    const briefSql = 'SELECT * FROM chapter_brief WHERE project_id = ? AND deleted_at IS NULL ORDER BY chapter_no ASC'
    const draftPlan = explainQuery(draftSql, [1])
    const briefPlan = explainQuery(briefSql, [1])
    const indexed = (plan: string): boolean => /SEARCH|COVERING INDEX/.test(plan)
    checks.push([`正文列表查询走索引（${draftPlan}）`, indexed(draftPlan)])
    checks.push([`细纲列表查询走索引（${briefPlan}）`, indexed(briefPlan)])

    /* ---------- 3. 维护动作可安全调用 ---------- */
    let maintenanceOk = true
    try {
      optimizeDatabase()
      checkpointWal()
    } catch {
      maintenanceOk = false
    }
    checks.push(['PRAGMA optimize 与 WAL checkpoint 可安全调用', maintenanceOk])
  } catch (error) {
    checks.push(['自检执行未抛错：' + (error instanceof Error ? error.message : String(error)), false])
  } finally {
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
    console.log('M14_SMOKE_FAILED')
    app.exit(1)
    return
  }
  console.log('M14_SMOKE_OK')
  app.exit(0)
}
