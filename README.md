# Inkwell

本地优先的 AI 长篇小说写作工作台 · **v1.1.0**

> 只要写好「设定 / 大纲 + 每章细纲」，剩下的交给连写。所有数据与密钥只留在本机。

## v1.1.0：精简功能 + 重排 UI

v1.0.1 之后按第六阶段计划完成了两件事（被砍掉的全功能代码保留在 GitHub 分支 `archive/v1.0.1-full`，随时可找回）：

- **精简功能**：只保留写作主流程 —— 书架 / 项目、设定与大纲、分卷、人物卡、真相文件（记忆）、细纲、正文生成 / 续写 / 重写 / 润色、连写队列（暂停 / 跳过 / 停止 / Steer / 逐章验收 / 断点续跑）、导出 TXT / MD / DOCX / EPUB、模型接入（官方 API / 自定义反代 / 角色-模型路由 / 用量）。
- **移除**：MCP Server、自动更新、审计与一键修复、文风画像与打分、全文检索、写作统计、内容导入（含 Vela）、向量 RAG、提示词覆写、题材包、PDF、多书库与迁移向导、回收站、备份管理。数据库结构保持 `schema_version = 11` 不变（表与迁移完整保留），旧数据可直接打开。
- **重排 UI**：现代简洁浅色（默认）+ 深色；传统写作软件式布局（左目录树 + 中编辑区 + 底部操作条，无右栏）。

## 界面与交互

- **书架（启动落地页）**：项目卡片（进度条 / 已写章数与字数或细纲章数 / 上次编辑时间），`⋯` 菜单可重命名或删除；「新建项目」弹窗填写书名、题材、计划章数、一句话灵感，可勾选「创建后用一句话生成设定、大纲与逐章细纲」。
- **工作区（一个项目）**：

```
┌────────────────────────────────────────────────────────────────────────────┐
│ ← 书架  《书名》 ...                          [连写] [导出] [模型] [设置] [☾] │
├──────────────┬─────────────────────────────────────────────────────────────┤
│ 书稿      ＋ │  第 3 章 · 旧怨                           [ 细纲 │ 正文 ]   │
│ ▾ 第一卷 · 山雨│                                                           │
│   ● 第1章 雨夜│                 稿纸式编辑区（宋体，限宽 760px）            │
│   ◉ 第3章 旧怨│                                                           │
│ 资料          ├─────────────────────────────────────────────────────────────┤
│  设定与大纲   │ [生成本章] [续写] [重写] [润色]            812 字 · 已保存  │
│  分卷管理     └─────────────────────────────────────────────────────────────┘
│  人物卡       连写时底栏变为：
│  真相文件      连写中 · 第 4/12 章 ▓▓▓░░ [暂停][跳过][停止] [Steer 输入…] [发送]
└──────────────┘
```

- **左侧 Binder**：「书稿」按 卷 → 章 展示（状态点 / 字数；右键或 `⋯` 菜单：重命名、从此章开始连写、删除章节；`+` 新建章节或分卷；`F2` 重命名、`Delete` 删除、`↑↓` 移动焦点，超过 200 行启用虚拟滚动）；「资料」为设定与大纲、分卷管理、人物卡、真相文件四个整页面板。Binder 可折叠、可拖拽调宽（160–360px），按项目记忆在 `ui_pref` 的 `ws:<projectId>` 键。
- **编辑区**：选中章节后顶部是「细纲 | 正文」两段式 Tab。正文单栏限宽、宋体排版；**自动保存**（停止输入 1.2 秒）+ `Ctrl+S` 立即保存 + 切章 / 卸载时冲刷，底部显示「保存中… / 未保存 / 已保存」；没有正文记录的章可以直接手写（首次保存自动建 v1）；支持多版本切换与删除当前版本。章节编辑区始终挂载、只切显隐，切 Tab 或查看资料都不丢未保存内容。
- **底部操作条**：贴窗口底边（位于编辑区列内）。正文 Tab 为「生成本章 / 续写 / 重写 / 润色 + 字数 / 保存状态」，细纲 Tab 为「AI 补全细纲 / 保存细纲 / 删除细纲 + 已填计数」；连写运行时由连写状态条接管，断点续跑时显示「继续连写 / 放弃」。
- **连写**：顶栏「连写」或章节菜单打开弹窗，设定 起始章 / 结束章 / 逐章验收（并提示范围内细纲数量与缺纲章节）；运行中可暂停、跳过、停止、发送 Steer；暂停 / 中断 / 失败 / 重启后底栏提示断点并支持继续或放弃。
- **模型页**（顶栏「模型」入口）：一页式四段 —— 官方 API（BYOK）、自定义反代（含风险须知）、角色与模型（架构师 / 写作 / 提取，含并发上限与失败回退）、用量（本地调用记账）。未配置模型时工作区顶栏下方给提示卡片。
- **设置**：外观（浅色 / 深色）与关于（版本、隐私与后台行为声明）。
- **导出**：顶栏「导出」弹窗支持 TXT / MD / DOCX / EPUB（内置 ZIP 写入器，零新增依赖），未写章节跳过；默认落在「文档 / Inkwell 导出 / 书名」，可一键打开目录。

### 快捷键

| 键 | 动作 |
|---|---|
| `Ctrl+S` | 立即保存当前编辑（正文或细纲） |
| `Ctrl+Enter` | 生成本章正文（先冲刷未保存稿） |
| `Ctrl+N` | 新建章节 |
| `Ctrl+E` | 导出成书 |
| `Ctrl+B` | 返回书架 |
| `Ctrl+,` | 打开设置 |
| `Alt+↑` / `Alt+↓` | 上一章 / 下一章 |
| `F2` / `Delete` | 目录树中重命名 / 删除选中章节 |
| `?`（非输入态）/ `Ctrl+/` | 快捷键速查 |
| `Ctrl+Shift+D` | 切换深浅主题 |
| `Esc` | 关闭弹层 / 取消 |

## 技术栈

| 层 | 选型 |
|---|---|
| 桌面框架 | Electron 44 |
| 构建 | electron-vite 5 + Vite 7 |
| UI | React 19 + Tailwind CSS 4 + Zustand |
| 数据 | better-sqlite3（N-API）+ Drizzle ORM（`schema_version = 11`，迁移 v1–v11 只追加） |
| 校验 | zod（所有 IPC 入参） |
| 生产依赖 | 仅 `better-sqlite3` / `drizzle-orm` / `zod` |

## 快速开始

```bash
npm install             # 安装依赖
npm run dev             # 开发模式（热更新）
npm run typecheck       # 双端类型检查
npm run build           # 构建到 out/
npm run smoke:all       # 构建一次并串行跑完 5 套自检
npm run smoke:render    # 可选：开隐藏窗口加载渲染产物并截屏校验（需桌面会话）
npm run dist:win        # 打包 Windows 安装包到 release/（NSIS）
npm run verify:pack     # 打包层真实运行探针（asar 白名单 + 原生模块解包 + 真的跑打包版）
npm run clean:release   # 清理唯一打包目录 release/（被占用时明确指出占用文件且不删任何东西）
```

> **国内网络**：若 `npm install` 后 Electron 二进制下载失败，先设置镜像：
> ```powershell
> $env:ELECTRON_MIRROR='https://npmmirror.com/mirrors/electron/'
> node node_modules/electron/install.js
> ```
> 本机 electron-builder 下载证书链可能报 `unable to verify the first certificate`；本地构建可临时 `NODE_TLS_REJECT_UNAUTHORIZED=0 npm run dist:win`（CI 不需要）。
> 若 shell 里残留 `ELECTRON_RUN_AS_NODE=1`，Electron 会以纯 Node 模式启动导致自检失败，跑自检前先清掉它。

## 自检（5 套）

| 命令 | 覆盖 |
|---|---|
| `npm run smoke` | 启动、单库初始化、持久化往返（`--smoke` 连跑两遍：`FIRST_RUN_OK` → `PERSISTENCE_OK`） |
| `npm run smoke:llm` | 本地假端点：向导（大纲+细纲）→ 细纲扩写 → 流式生成 → 续写 → 重写（`PIPELINE_OK`） |
| `npm run smoke:core` | 核心写作闭环：向导 → 分卷 / 人物卡 → 连写 6 章（记忆 / 七个真相文件）→ 中断 → 断点续跑 → Steer → 导出四格式（含 ZIP 往返）→ 索引查询计划 / schema / WAL 维护（`CORE_OK`） |
| `npm run smoke:model` | 端点 CRUD、密钥留空不覆盖、自定义反代字段、健康检查成功 / 失败、角色路由 CRUD 与旧库 reviewer 行过滤、未配置角色回落默认端点、用量记账（`MODEL_SMOKE_OK`） |
| `npm run smoke:ui` | 界面契约：schema v11、`ws:<projectId>` 布局记忆往返、pref / `pipeline:discard` 通道；渲染产物包含新界面关键文案与精简快捷键、不再包含旧机制文案；preload 不再暴露已删通道（`UI_SMOKE_OK`） |

- `npm run smoke:all` 只构建一次，随后串行跑完 5 套；统一使用临时 userData 目录，不污染真实数据。
- 说明：`smoke:ui` 运行在主进程，断言的是**构建产物里的界面契约**与 `ui_pref` 往返，不是 DOM 自动化；真实交互仍建议按上表流程手动走一遍。
- 可选 `npm run smoke:render`（`--smoke-render`）：真的开一个隐藏 `BrowserWindow` 加载渲染产物，断言书架首屏文字 / 按钮存在 / `capturePage()` 截图非空白（写到 `%TEMP%\inkwell-render-smoke.png`）。不放进 `smoke:all` 与 CI 探针（CI 运行器无桌面会话，隐藏窗口抓帧不稳定），用于改动 Chromium 运行库后回归验证。

### 打包层真实运行探针（`npm run verify:pack`）

历史教训：只做 typecheck + 打包 + 量体积，从不运行打包后的应用 —— 曾经「裁剪 drizzle-orm 方言目录 → `sql/sql.js` 找不到 `pg-core/columns/enum.js` → 启动即崩」而 CI 全绿。现在打包后执行 `npm run verify:pack`：

1. 断言产物结构、asar 白名单（含上述易被裁剪的依赖文件）与 `better-sqlite3` 原生模块已解包到 `app.asar.unpacked`；
2. 把 `win-unpacked` 复制到 `%TEMP%`（不要就地运行，否则会占用文件导致下次清理 / 打包失败），真的启动打包版跑 `--smoke`（两遍，验证跨进程持久化）与 `--smoke-core`。

CI `size-watchdog` 已接入 typecheck、打包、体积门禁与 `verify:pack`。

## 打包与发布

- `npm run dist:win` 产出 NSIS 安装包到唯一打包目录 `release/`（Windows x64，`perMachine:false`，可改安装目录）。
- 体积门禁（CI）：安装包 ≤120MB、解包 ≤400MB、`release/` ≤550MB；`release/` 不允许 `*.tmp` 残留或多份安装包。
- **v1.1.0 实测**：安装包 `Inkwell-1.1.0-x64-setup.exe` **约 82.3MB**（v1.0.1 为 90.4MB，−8.1MB）；解包 **约 297MB**（v1.0.1 为 334.8MB，−37.8MB）。其中约 99% 是 Electron 运行时（单个 `Inkwell.exe` 约 235MB），应用自身代码与依赖约 10MB —— asar 内只打包了 `better-sqlite3` / `drizzle-orm` / `zod`（含其必要传递依赖）与编译产物。
- **可选运行库裁剪**（`scripts/after-pack.cjs`）：Inkwell 界面是纯 DOM/CSS，不使用 WebGPU / WebGL / Vulkan，打包后由 `afterPack` 移除 `dxcompiler.dll`、`dxil.dll`、`vk_swiftshader.dll`、`vk_swiftshader_icd.json`、`vulkan-1.dll`（约 32.2MB 未压缩）。**保留** `ffmpeg.dll`（实测 Electron 渲染进程启动依赖它）、`d3dcompiler_47.dll`（ANGLE/D3D11 着色器编译）与 Chromium 许可证文件。已用打包版 `--smoke-render` 正反验证：裁掉上述文件首屏渲染正常（截图非空白），裁掉 `ffmpeg.dll` 会直接加载失败；`verify:pack` 同时断言「5 项已裁 + 必需运行库仍在」。
- 安装包**未做代码签名**，首次运行会有 SmartScreen 提示；需要签名时在 CI 注入 `CSC_LINK` / `CSC_KEY_PASSWORD` 即可。
- **自动更新已随精简移除**：新版本手动下载安装包覆盖安装即可（覆盖安装不会丢数据）。

## 数据与隐私

- **不联网**：除你显式配置的模型端点外，应用不向任何服务器发送数据；没有遥测、没有上报。
- **密钥只存本机**：API Key 经 Electron `safeStorage`（系统级加密）后保存在本地 SQLite，不落明文。
- **不自启 / 不驻留**：不写开机登录项、不创建托盘常驻；关闭即彻底退出，无残留进程。
- **数据与升级**：单库启动逻辑与配置文件格式沿用既有实现（兼容已有配置与旧库）；`schema_version = 11` 与全部迁移原样保留，迁移在事务中执行，升级前对非空库自动生成 `backups/*-pre-migrate-vN.db` 快照。
- **删除语义**：删除项目 / 章节 / 正文使用软删标记，界面不再提供回收站与备份管理面板；如需彻底清理或备份请自行处理数据目录。

## 目录结构（节选）

```
src/
  main/                 # 主进程：db / engine / llm / providers / export / ipc / smoke-*
  preload/              # contextBridge 白名单 API
  shared/               # IPC 通道与 zod 入参校验、共享类型
  renderer/src/
    pages/              # Bookshelf / Workspace / Model / Settings
    components/         # ui（统一组件层）、workspace（Binder / DraftEditor / BriefEditor / PipelineFooter / PipelineDialog）
    stores/             # Zustand appStore
    styles/global.css   # 设计令牌（浅 / 深）与基础样式
scripts/                # smoke-all / verify-pack / after-pack / clean-release / git-round / git-rollback
release/                # 唯一打包目录（gitignore）
```

## Git 工作流

每轮小步提交并自动打快照标签，回滚前自动备份为 `rescue/*`：

```powershell
powershell -File scripts/git-round.ps1 -Message "Mxx: <摘要>" [-Push]
powershell -File scripts/git-rollback.ps1 -Tag snapshot/<时间>-<短SHA>
```

## 许可

MIT
