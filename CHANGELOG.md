# 变更日志

本文件记录 EasyModel 3D 的显著变更，格式参考 Keep a Changelog。

## [1.1.1] — 2026-12-22 参数化 CAD 内核修复与发布物料

### 修复

- **打包后几何内核 wasm 路径错误**（`electron/ipc/cad.ts`）：构建产物中的 wasm 实际位于
  `dist/renderer/assets/opencascade.wasm`，主进程却按 `dist/electron/renderer/assets/...`
  查找，node_modules 回退路径在打包后也不存在，结果是**安装版中的参数化 CAD 完全不可用**
  （草图拉伸、STEP 导入导出、内核体积与表面积计算均无法工作）。
  路径计算抽到 `electron/ipc/occtWasmPath.ts` 纯函数模块，并补充单元测试。
- **生产构建 CSP 禁止 WebAssembly 编译**（`index.html`）：`script-src 'self'` 未放开
  `'wasm-unsafe-eval'`，浏览器拒绝实例化 wasm 内核，渲染进程报
  `CompileError: Compiling or instantiating WebAssembly module violates ...`
  并连带中止几何内核。补充单元测试锁定该约束。

### 验证

- `npm run capture:cad` 实机验证由失败转为通过：几何内核就绪、草图拉伸生成特征、
  属性面板给出内核精确体积与表面积、STEP 导出文件头为 `ISO-10303-21`、
  STEP 导入后模型树新增「导入实体 1」。
- `scripts/verify-cad.cjs` 的依赖文案断言改为精确匹配（原断言用 `includes`
  会先命中「1 个特征依赖此草图」统计文案）。
- 新增 `tests/unit/occtWasmPath.test.ts`、`tests/unit/rendererCsp.test.ts`。

### 工程与发布

- 新增 `.github/workflows/ci.yml`：lint、typecheck、format:check、测试与构建的持续校验。
- 新增 `.github/workflows/release.yml`：推送 `v*` 标签时在 windows-latest 上构建 NSIS
  安装包并发布为 GitHub Release 资产（安装包约 130 MB，超过仓库单文件 100 MB 上限，
  因此只走 Releases 分发，不进入 Git 历史）。
- 新增 `scripts/publish-release.ps1`：本地发布 Release 并上传安装包资产，
  复用系统凭据管理器中的 GitHub 凭据，不落地明文口令。
- 新增 `scripts/capture-readme.cjs`：采集 README 界面截图与演示动画帧，
  截图全部来自真实运行的应用。
- 新增 `docs/images/`：README 与文档使用的真实界面截图与演示动图。
- electron-builder 补充 GitHub 发布配置（owner/repo）。

### 文档

- README 重写为三维引擎项目风格：徽章、演示动图、界面画廊、下载与发布说明、
  路线图与已知限制。
- `docs/packaging.md` 补充 Release 分发流程与 1.1.1 发布记录。

## [未发布] — 文档与工程收尾

### 文档

- README 重写为精简入口：能力概览表取代逐阶段功能清单，菜单命令名称与快捷键
  与 `src/core/commands/registry.ts` 逐条核对；工程文件 schema 更正为 1.3；
  「求解结果的工程文件持久化与多工况管理」从「未实现」移入「已实现」；
  决策记录索引补齐 ADR-0013 / ADR-0014。
- `docs/user-manual.md`：版本号更新到 1.1.0；更正 `Ctrl+0` 语义（重置布局，
  而非适配模型）；「分析 → 网格」更正为「分析 → 前处理」，「分析 → 材料」更正为
  「分析 → 材料库」；补记 `F1` 快捷键；明确 Gmsh 路径可在前处理面板指定，
  CalculiX 由 `PATH` 与常见安装目录自动查找。
- `docs/decisions/ADR-0013`：标注结果持久化与多工况已由 ADR-0014 及 1.1.0 实现。
- `docs/audit/1.0.1-baseline.md`：追加「后续状态」小节，记录该报告中的历史缺口在
  1.1.0 的处理结果，保留 1.0.1 当时的原始结论不改写。

### 工程

- 新增 `.editorconfig`：统一 UTF-8、LF 换行、2 空格缩进与文件末尾换行，
  与 `.prettierrc.json` 保持一致。
- 新增 `CONTRIBUTING.md`：提交规范、本地校验命令与实机验证脚本说明。
- 格式化归一：`npm run format:check` 此前在 65 个文件上失败（阶段 8 ~ 1.1.0 新增代码
  未统一执行 Prettier）。本次对全仓库执行 `prettier --write`，纯排版变更，
  不改变任何运行逻辑；lint、typecheck、599 个测试用例与生产构建复跑全部通过。
- `npm run verify` 增加 `format:check` 步骤，把格式校验纳入一条命令的发布门槛。
- `.prettierignore` 补充 `.comate/` 与 `.vitest/`（工具产物目录，不参与格式化）。
- 重新生成 `release/EasyModel3D-Setup-1.1.0.exe`（132,773,455 字节，
  SHA-256 `4D119D548163EEBE0036EE50BDFD72CF0DB1E914E35138A06D9A61802C7BCF59`），
  使安装包与收尾后的源码树一致；`release/win-unpacked/EasyModel 3D.exe`
  冒烟启动通过（主窗口标题「未命名工程 - EasyModel 3D」，关闭后无残留进程）。
  校验值记录在 `docs/packaging.md` 第 7 节。

## [1.1.0] — 2026-12-20 阶段 B：CAE 工程数据管理升级（多工况与结果持久化）

### 新增

- 多分析工况管理（B-01/B-03/B-04）：
  - 工程数据模型升级：`document.simulation` 从单工况变为多工况容器
    （`cases[]` + `results[]` + `activeCaseId`），工况带描述、时间戳与求解器选项；
  - 「分析 → 前处理」面板新增工况列表：创建、重命名、复制（约束与载荷随复制、
    重新生成 ID）、删除、切换；列表实时显示每个工况使用的网格与就绪状态；
  - 工况间数据隔离：编辑工况 A 不影响工况 B；切换工况不会复用另一工况的结果；
  - 求解针对当前激活工况进行。
- 求解结果持久化（B-05）：
  - 求解成功后结果与工况 ID、网格签名、工况输入签名、源对象签名绑定，
    追加保存到工程（历史可追溯，新结果不覆盖旧结果）；
  - 保存工程时结果随 `.em3d` 一起原子写入；重新打开工程后结果面板与云图自动恢复
    （仅有效结果显示云图）；
  - 存储策略采用结果内嵌 `.em3d`（ADR-0014）：与网格内嵌约定和原子写入一致，
    教学规模结果 JSON 增量在数百 KB 量级。
- 结果有效性与过期机制（B-06）：
  - 统一由 `evaluateResultStatus` 判定四种状态：`valid` / `stale` / `corrupt` /
    `missing`，使用稳定签名判定（不依赖时间戳）；
  - 修改几何、重新网格化、修改载荷/约束/求解设置后旧结果自动过期；
    仅改变视口、显隐、名称等显示字段不会使结果过期；
  - 过期或损坏结果：云图自动清除、CSV / 报告导出被明确拒绝并说明原因；
    损坏结果只警告隔离，不阻断工程打开。
- 结果历史与对比（B-07）：
  - 结果面板新增「求解历史」：同一工况保留多次求解记录（时间、求解器版本、
    网格规模、极值摘要），可查看、删除任意历史结果；
  - 支持选择两条结果对比最大位移、最大 von Mises 应力与网格规模；
    网格不同或工况不同时明确提示不能等价比较。
- 数据校验与迁移（B-02）：
  - 工程文件容器版本升级为 1.3，新增 `1.2 → 1.3` 迁移规则：
    旧单工况自动包装为多工况容器（含时间戳补齐），旧工程可直接打开；
  - 校验器新增仿真容器规则：工况 ID 唯一、激活工况悬空警告、结果引用完整性、
    损坏结果隔离（警告不阻断）。

### 测试

- 新增 7 个测试文件、40+ 用例：工况增删改查与复制、输入签名稳定性、
  1.2 → 1.3 迁移、仿真容器校验与损坏隔离、结果持久化往返、有效性判定全分支、
  历史对比、多工况服务与界面交互；全量 595 用例通过（4 个真实求解器集成用例
  在无 Gmsh/CalculiX 环境按约定跳过）。

### 文档

- `docs/data-format.md` 同步 1.3 容器结构、迁移链与结果有效性规则；
- 新增 `docs/decisions/ADR-0014-结果持久化存储策略.md`；
- `docs/api.md`、`docs/architecture.md`、`docs/requirements.md`、
  `docs/test-plan.md`、`docs/user-manual.md` 同步多工况与结果持久化能力。

## [1.0.1] — 2026-12-20 阶段 A 加固：安全审计与错误处理规范

### 变更

- 统一错误处理规范（阶段 A-A05）：
  - 新增 `src/core/errors/appError.ts`：12 类应用错误码（工程 IO / 格式、内核、
    网格、求解器、结果解析与过期）、`AppError`、用户消息提取 `describeError`
    （不暴露堆栈）与 `logAppError`（阶段 + 错误码 + 非敏感上下文日志）；
  - 求解链路错误结构化：主进程按「取消 > 超时 > 退出码异常」归类失败原因
    （`electron/ipc/solverErrors.ts` 纯函数），修复「取消被伪装成求解失败」；
    取消时状态栏提示「求解已取消」，不再显示为失败；
  - 求解 / 网格生成 / 工程读写服务失败结果带 `errorCode` 字段；
  - 工程文件读取增加 256MB 体积上限（`electron/ipc/fileLimits.ts`），防止异常或
    恶意超大文件拖垮进程。
- 文档一致性修正（阶段 A-A03）：`requirements.md` 与 `api.md` 更正
  `analysis.solve` 的实现状态描述（阶段 11 已接入界面）。
- 新增 `docs/audit/1.0.1-baseline.md`（1.0.0 现状审计与质量基线）与
  `docs/audit/1.0.1-security-review.md`（IPC 与外部进程安全审计）。
- 测试：新增错误码归类、体积防护等 17 个用例；全量 536 用例通过。

## [1.0.0] — 阶段 12：发布和维护（首个正式发布版）

### 新增

- Windows NSIS 安装包（`npm run dist`）：
  - electron-builder 配置完善：asar、x64、可选安装目录、桌面/开始菜单快捷方式、
    安装时展示许可证；
  - 应用图标 `build/icon.png`（512×512 立方线框风格）；
  - 安装包只含 `dist`、`package.json`、`LICENSE` 与许可证报告，
    排除 `node_modules`（主进程仅依赖 Electron 与 Node 内置模块，已核实），
    产物 `EasyModel3D-Setup-1.0.0.exe` 约 127 MB；
  - 免安装目录版 `release/win-unpacked/` 冒烟启动验证通过。
- 第三方依赖许可证报告：
  - `scripts/generate-licenses.cjs` 扫描运行时依赖与传递依赖，
    生成 `docs/third-party-licenses.md`（顶层 6 个、传递 517 个）；
  - opencascade.js 为 LGPL-2.1-only，分发要求（随附许可证文本、源码链接、
    可重新链接）已在报告中说明；Gmsh / CalculiX 为外部子进程调用不捆绑，
    不触发 GPL 传染；
  - 新增 npm 脚本 `generate-licenses`。
- 文档：
  - `docs/user-manual.md` 用户手册（安装、界面、建模、材料、分析流程、故障排查）；
  - `docs/packaging.md` 打包与发布策略（求解器不捆绑策略、离线运行验证、
    全新 Windows 环境安装清单、异常退出与文件恢复验证步骤、发布前检查清单）；
  - 补齐 `LICENSE`（MIT）文件。
- 发布加固：生产构建 CSP 移除开发服务器地址（`connect-src 'self'`）。

### 变更

- 版本号 0.11.0 → 1.0.0；README 更新至发布状态（安装包、发布文档入口）。
- 清理临时文件：删除自述为临时诊断工具的 `scripts/debug-kernel-probe.cjs`。

### 验证

- 打包版应用（win-unpacked）冒烟启动正常（窗口标题、主进程启动日志确认）；
- 全量 `npm run verify`（lint / typecheck / 单元与组件测试 / build）执行；
- 工程持久化实机验证脚本（`npm run capture:project`）执行。

### 已知限制

- 未做代码签名：安装时 SmartScreen 提示"未知发布者"属正常现象；
- 安装包仅在 x64 Windows 验证，未覆盖 ARM 设备；
- 求解结果的工程文件持久化与多工况管理仍为规划项。

## [0.11.0] — 阶段 11：后处理和报告

### 新增

- 结果数据模型（`src/core/simulation/resultModel.ts`）：
  - FRD 解析结果 → 网格对齐：位移按 1 基节点号映射到 0 基节点索引（越界直接失败），
    计算每节点位移量值；
  - 单元 von Mises 应力按相邻单元平均为节点应力（单元号越界跳过并警告，
    孤儿节点记 0 并警告）；
  - 极值（最大合位移、von Mises 最大/最小）含节点位置；过期判定依据
    `meshSourceSignature` 与节点/单元数。
- 后处理纯函数（`src/core/postprocess/`）：
  - `colormap.ts`：jet 色带（蓝低红高）、图例 CSS 渐变与刻度；
  - `csvExport.ts`：节点位移 CSV（mm）与节点 von Mises CSV（MPa），1 基节点号、
    表头带单位；
  - `report.ts`：Markdown 分析报告（求解器版本、网格信息、材料、边界条件与载荷、
    结果摘要、警告、教学用途适用范围说明）。
- 结果云图渲染：
  - `src/engines/geometry/resultDisplayGeometry.ts`：变形 + 顶点色云图几何，
    不修改 `MeshData` 与结果数据；
  - `ModelLayer.setResultOverlay`：云图覆盖层生命周期由渲染层管理（替换/清除释放
    GPU 资源），覆盖层存在时隐藏半透明表面、保留未变形线框对照；
  - `ViewportEngine` / `viewportController` 转发；对象删除时覆盖层同步清理。
- 结果状态与应用服务：
  - `src/stores/resultStore.ts`：会话级结果、场量、变形比例（1 = 真实比例，
    0 ~ 20 可调）与云图开关；
  - `src/modules/simulation/resultService.ts`：`solveAndStore`（求解 → 结果建模 →
    状态 → 云图）、`syncResultOverlay`（结果/场量/比例/网格变化时重建）、
    CSV 与报告导出（结果过期时禁用）。
- 界面：
  - 「分析 → 求解」启用（`analysis.solve`）：真实调用 CalculiX，成功后自动打开
    结果面板；「分析 → 结果查看」（`analysis.results`）打开 `ResultsDialog`；
  - `ResultsDialog`：求解信息、极值（节点号 1 基）、场量选择（无应力结果时
    von Mises 禁用）、变形比例滑块与真实比例按钮、数值范围、过期警告、
    三类导出与求解日志；
  - 视口右侧图例：随场量与结果更新，端点数值与数据范围一致。
- 导出 IPC（`sim:export-result`）：渲染进程提交内容与默认文件名，主进程弹出
  保存对话框（CSV / Markdown 过滤器）并原子写入；preload 受控暴露 `exportResult`。
- 文档：ADR-0013（后处理与结果数据模型），更新架构、需求、数据格式、API、测试计划。

### 测试

- 新增 6 个测试文件：结果数据模型（12）、颜色映射（6）、CSV 导出（4）、
  分析报告（3）、云图几何（5）、结果面板组件（6）；更新模型图层与命令测试。
- 全量 `npm test`：519 个用例通过（无 ccx / gmsh 时真实集成用例明确跳过）；
  `typecheck`、`lint`、`build` 全部通过。
- 真实求解器下的云图端到端验收需在装有 `ccx.exe` 的机器执行
  `npm run test:solver` 后按 README 步骤实机检查（见 `docs/test-plan.md`）。

## [0.9.0] — 阶段 9：CAE 前处理界面；阶段 10：静力学求解核心链路

### 新增

- 阶段 9（前处理界面与工作流，本次补齐）：
  - `src/components/AnalysisDialog/`：分析前处理面板，检测 Gmsh、选择实体与单元尺寸、
    生成网格、显示节点/单元数与 Tet4 质量，勾选面组定义固定约束、集中力与压力，
    保存分析工况并显示就绪性问题；「分析 → 前处理」命令已启用。
  - `src/modules/simulation/meshService.ts`：内核导出 STEP → Gmsh IPC → MSH 2.2 解析 →
    质量摘要 → 网格对象写入工程；提供可单测的 `buildMeshDataFromMsh` 纯函数。
  - `src/modules/simulation/caseService.ts` 与 `src/core/simulation/caseEditor.ts`：
    工况创建/编辑/保存与引用完整性检查，拒绝未知类型、空面组与非法数值。
  - `src/engines/geometry/meshDisplayGeometry.ts` 与模型图层：有限元网格以半透明表面
    加去重线框显示，显隐/删除/主题切换与工程对象同步。
  - `documentStore.setSimulation`：工况随工程持久化；删除网格或源对象时清除工况引用。
  - `scripts/verify-gmsh-real.py` 与 `npm run test:gmsh`：真实 Gmsh 网格验收入口。
- 阶段 9（前处理，补齐构建阻塞与数据链路）：
  - `src/core/simulation/types.ts` / `mshParser.ts` / `meshQuality.ts` / `validator.ts`：
    网格数据契约、MSH 2.2 ASCII 解析、Tet4 质量统计与工况就绪性校验（纯函数）。
  - `electron/ipc/simulation.ts`：Gmsh CLI 检测、STEP 临时写入、网格化子进程、
    超时与日志收集，统一经 preload 受控 IPC 调用。
  - 工程 schema 升级到 1.2：`mesh` 对象与 `document.simulation` 单工况持久化与迁移。
- 阶段 10（有限元静力学求解）：
  - `src/core/simulation/solverTypes.ts` / `inpWriter.ts` / `frdParser.ts` /
    `cantileverTheory.ts`：单位契约、`.inp` 输入生成、FRD 结果解析与悬臂梁解析解基准。
  - `electron/ipc/solver.ts`：CalculiX 检测、临时工作目录、进程启动、取消、超时、
    退出码检查、日志与结果文件返回；`keepFiles` 用于复现调试。
  - `src/modules/simulation/simulationService.ts`：界面唯一求解入口
    （校验 → 输入 → IPC → 解析），不修改工程数据、不伪造结果。
  - preload / IPC 通道 / 类型声明新增 `checkCalculix`、`solve`、`cancelSolve`。
  - 文档：新增 ADR-0011（Gmsh）与 ADR-0012（CalculiX），更新架构、需求、数据格式、
    API、测试计划。
  - `npm run test:solver` 与 `EM3D_CCX_PATH` 环境变量：真实求解器验收入口。

### 修复

- 阶段 9 遗留的 10 个 TypeScript 错误（子进程类型与路径 narrowing）与 5 个 Lint 错误，
  恢复 `typecheck` / `lint` / `build` 基线。
- **真实求解器发现的两个关键缺陷**：`.inp` 的 `*NSET` 必须使用 1 基节点编号
  （0 基会让 CalculiX 求解阶段静默挂起）；CalculiX 的 DISP 块声明 `ALL` 派生分量但
  数据行只含前 3 列，解析器按分量名定位并兼容缺失尾列。两者均有回归测试。
- 两个辅助脚本的未使用变量清理（`scripts/debug-kernel-probe.cjs`、`scripts/verify-cad.cjs`）。

### 测试

- 新增 5 个单元/集成测试文件：`.inp` 结构、压力面积换算与节点编号回归、FRD 解析、
  悬臂梁解析解、真实 CalculiX 集成验证。
- 阶段 9 界面补齐后新增 / 更新 8 个测试文件：工况编辑、MSH → MeshData、
  网格显示几何、分析面板组件、工况持久化、网格图层、命令状态与真实 Gmsh 网格解析；
  `npm run test:gmsh` + `EM3D_GMSH_MSH` 为真实网格验收入口。
- 全量：`npm test` 485 个用例通过（无 ccx 时 1 个集成用例明确跳过）；
  `typecheck`、`lint`、`build` 全部通过。
- 真实 Gmsh 5.0 网格验收：192 节点 / 536 四面体 / 6 个面组，解析、质量摘要、
  生成器追溯全部通过；CLI 子进程链路仍需在装有 `gmsh.exe` 的机器上实机确认。
- 真实求解器验收（CalculiX 2.22，2026-12-20）：悬臂梁 100×10×10 mm、1000 N，
  解析挠度 1.9048 mm；粗网格 0.7182 mm（误差 62.3%）、细网格 1.5786 mm（误差 17.1%），
  误差随网格加密下降；应力与梁理论同量级。

### 已知限制

- 阶段 9 的网格生成与阶段 10 的求解**尚未接入菜单/面板**，界面命令仍显示「未实现」；
  这是明确的未完成项，不能用假按钮伪装。
- Gmsh CLI 实机验收未完成（本机未安装 gmsh.exe）；MSH 解析与质量统计已有单元测试。
- 线性 Tet4 常应变单元弯曲偏硬，结果仅用于教学与趋势验证，不得作为工程安全依据。
- 压力面法向按网格质心推断，适用于凸体/梁类模型；复杂凹形几何需后续显式面法向定义。
- 求解输入、日志与结果默认不写入 `.em3d`，仅随进程返回；`keepFiles` 用于复现。

## [0.8.0] — 阶段 8：参数化 CAD 几何内核

### 新增

- 计算引擎层 `src/engines/kernel/`：真实几何内核接入。
  - `GeometryKernelAdapter`：内核对外唯一入口，懒加载单例，并发加载共享，
    失败不自动重试；未就绪时所有操作返回 `NOT_READY`，不静默失败。
  - `occt/occtAdapter.ts`：唯一直接接触 OpenCascade.js 绑定的文件，
    实现基础体（长方体/球/圆柱/圆锥）、布尔并/差/交、拉伸（含内轮廓孔）、
    旋转、精确体积/表面积测量（`BRepGProp`）、B-rep 网格离散、
    STEP 导入导出与多实体拆分。
  - `occt/occtLoader.ts` 与 `occt/bootstrap.*`：wasm 二进制按环境获取
    （桌面经 `cad:read-wasm` IPC、浏览器预览 fetch 回退、测试直读 node_modules）。
  - 内核信息：OpenCascade 7.4.0 / opencascade.js 1.1.1 / LGPL-2.1-only。
- 核心层 `src/core/sketch/`：草图数据模型（直线/圆/矩形，12 种约束），
  自研 Levenberg–Marquardt 数值求解器（纯 TypeScript，无第三方依赖），
  画布映射纯函数与轮廓提取（外轮廓 + 内孔识别，供拉伸使用）。
- 核心层 `src/core/cad/`：特征与实体类型（`FeatureDefinition` extrude/revolve、
  `SolidSource` boolean/imported）、特征参数规格与校验、
  对象签名与依赖查询（FNV-1a 哈希，循环依赖保护）。
- 应用服务 `src/modules/cad/`：`kernelService`（内核状态门面）、
  `shapeService`（形状求值 + 求值签名三级缓存：形状/几何/测量）、
  `cadService`（界面唯一入口，全部走可撤销命令；特征创建失败不留空对象）。
- 计算引擎层 `src/engines/geometry/`：`brepMesh.ts`（内核网格 → Three.js 几何体）、
  `sketchGeometry.ts`（草图线框几何体）。
- 界面：草图编辑器（`SketchEditor`：选择/直线/矩形/圆四工具、约束添加、
  求解与保存）、特征对话框（`FeatureDialog`：拉伸距离/旋转角度与旋转轴）、
  属性面板内核区块（`KernelProperties`：精确体积与表面积）、
  状态栏内核状态指示（未加载/加载中/就绪/加载失败）。
- 模型树按「实体 / 草图 / 特征 / 网格」分组，并显示依赖文案
  （特征 → 基于哪张草图；布尔实体 → 表达式；STEP 导入 → 文件名；
  草图 → 依赖它的特征数量）；双击草图节点直接进入编辑器。
- 主进程 `electron/ipc/cad.ts`：`cad:read-wasm`、`cad:import-step`、
  `cad:export-step` 三个受控 IPC 通道（文件对话框 + 原子写入）。
- 菜单与工具栏：「建模」新增草图/编辑草图/拉伸/旋转/布尔并集/差集/交集，
  「文件」新增 STEP 导入/导出，全部转为已实现。
- 脚本 `scripts/verify-cad.cjs`：Electron 离屏实机验证脚本，
  完成「草图 → 拉伸 → 内核就绪 → 精确体积 → STEP 导出 → STEP 导入」闭环。
- 文档：新增 ADR-0010（OpenCascade 几何内核集成），
  更新 README、CHANGELOG 与架构、需求、API、数据格式、测试计划、AI 协作约定。

### 变更

- 工程文档 schema 从 1.0 升级到 1.1：新增 `sketch`、`feature`、`solid`
  三类对象（含 `SketchData`/`FeatureDefinition`/`SolidSource` 载荷），
  旧工程经 `migrations.ts` 自动迁移；`mesh` 类型为阶段 9 预留。
- `ModelLayer` 支持三类显示内容：基础几何体（阶段 3 参数化网格）、
  特征/实体（经 `DisplayGeometryProvider` 注入内核 B-rep 网格）、
  草图（二维线框，不参与拾取）；内核未就绪时保留旧网格只同步显隐与变换。
- 新增依赖 `opencascade.js@1.1.1`（wasm 约 65 MB，懒加载不影响启动速度）。
- 版本号升级到 0.8.0，新增 `npm run capture:cad` 实机验证入口。

### 修复

- 接力修复上一轮遗留的 4 个失败测试：包围盒期望值（矩形宽 20 时 maxX 应为 20）、
  半径约束拒绝用例参数、草图编辑器两处 `getByText` 与工具按钮文本歧义
  （改用 `sketch-entity-*` testid 前缀匹配）。

### 测试

- 新增 8 个测试文件、99 个用例：`occtKernel.test.ts`（21 例，加载真实 wasm
  以解析基准验证全部内核操作与 STEP 往返）、`sketchSolver.test.ts`（24 例，
  12 种约束）、`cadService.test.ts`（19 例）、`sketchView.test.ts`（10 例）、
  `SketchEditor.test.tsx`（6 例）、`shapeService.test.ts`（7 例）、
  `cadSignature.test.ts`（6 例）、`cadParameters.test.ts`（6 例）；
  另有既有用例随 schema 1.1 更新。
- 全量：54 个测试文件、410 个用例全部通过；lint、typecheck、build 全部通过。
- 实机验证：真实 Electron 进程完成闭环——内核加载至「就绪」、
  草图绘制并保存、拉伸 20 mm 后模型树出现特征且依赖文案正确、
  属性面板给出精确 B-rep 体积、STEP 导出文件含 `ISO-10303-21` 头、
  STEP 导入恢复实体对象，`consoleErrors` 为空。

### 已知限制

- 基础几何体（长方体/球/圆柱/圆锥）仍走阶段 3 的参数化网格与解析公式，
  其工程属性仍是解析计算结果；内核 `createPrimitive` 为后续统一预留。
- 多实体 STEP 文件导入时每个对象复制完整 STEP 文本（按 `solidIndex` 区分），
  工程文件体积会相应增大；待后续阶段改为共享存储。
- 浏览器预览模式下内核经 fetch 回退加载（一次性下载约 65 MB），
  STEP 导入/导出依赖主进程文件对话框，仅桌面端可用。
- 草图矩形仅左下角点可参与约束（宽高由求解变量导出）；草图约束求解器
  对过约束情形可能不收敛，界面给出「未收敛」提示而非静默失败。
- 特征只支持单轮廓拉伸与旋转（extrude/revolve），抽壳、扫掠、放样未实现。
- 内核首次使用时有一次加载等待（65 MB wasm）；加载失败后提示明确错误，
  网格模式下基础建模不受影响。

## [0.7.0] — 阶段 7：工程属性与材料

### 新增

- 核心层 `src/core/units/`：单位换算模块（全软件唯一的换算入口），
  基准单位为长度 mm、面积 mm²、体积 mm³、质量 kg、密度 g/cm³；
  提供换算函数、数值格式化与按量级挑选的备选单位。
- 核心层 `src/core/materials/`：材料数据结构、校验规则与材料库读取；
  `materials/materials.json` 收录 14 种材料，覆盖金属、塑料、木材、
  陶瓷与复合材料，每种都带单位、数据来源与适用范围。
- 核心层 `src/core/properties/`：几何属性解析计算——体积、表面积、
  重心与质量，不依赖 Three.js，可独立单测。
- 引擎层 `src/engines/geometry/meshMeasurement.ts`：用散度定理测量显示网格的
  体积与表面积，用于量化三角网格离散误差。
- 应用服务 `src/modules/materials/materialService.ts`（材料查询、分配、清除）
  与 `src/modules/properties/propertiesService.ts`（对象与工程属性汇总）。
- 命令 `src/core/history/commands/setMaterialCommand.ts`：材料分配进入
  统一撤销历史，可撤销、可重做。
- 界面：属性面板新增「材料」选择器与「工程属性」区块（体积、表面积、质量、
  重心、密度、数据来源、适用范围、计算方法与网格实测偏差）；
  工程区新增总体积、总表面积与总质量；新增材料库对话框
  （`src/components/common/MaterialLibraryDialog.tsx`）。
- 脚本 `scripts/verify-materials.cjs`：Electron 离屏实机验证脚本，
  以两个真实进程完成「建模 → 分配材料 → 撤销 / 重做 → 材料库 → 保存 →
  重新打开」闭环，输出截图与报告。
- 文档：新增 ADR-0009（材料库与工程属性计算），
  更新架构、需求、API、数据格式与测试计划。

### 变更

- 菜单「分析 → 材料」由「未实现」转为「已实现」，打开材料库对话框。
- `ProjectDocument` 新增可选字段 `materials`：保存工程时写入实际用到的
  材料快照，使工程自包含、结果可复现；旧工程文件不受影响，容器版本仍为 v1.0。
- 打开工程时校验材料快照；对象引用的材料在快照与内置材料库中都不存在时
  给出警告（不阻断打开）。
- `useUiStore` 的对话框类型新增 `materials`。
- 版本号升级到 0.7.0，新增 `npm run capture:materials` 实机验证入口。

### 修复

- 备选单位只在数量级可读时出现，界面不再出现 `0.0001 m³` 这类无阅读价值的数值。
- 非均匀缩放的球体 / 圆柱体 / 圆锥体现在明确显示「不可用（非均匀缩放下表面积
  没有闭式解）」，而不是给出一个看起来精确的错误值。

### 测试

- 新增 8 个测试文件、62 个用例（单位换算、几何属性、网格实测、材料校验、
  材料命令、材料服务、工程属性服务、属性面板材料与工程属性）。
- 全量：46 个测试文件、302 个用例全部通过；lint、typecheck、build 全部通过。
- 实机验证：真实 Electron 进程完成闭环——长方体 100×50×30 的体积
  `150000 mm³` / `150 cm³`、表面积 `19000 mm²` / `190 cm²`；
  分配 Q235 后质量 `1.1775 kg` / `1177.5 g`、密度 `7.85 g/cm³`、
  来源 `GB/T 700-2006《碳素结构钢》`；Ctrl+Z 撤销后质量回到「未指定材料」，
  Ctrl+Y 重做后恢复；材料库对话框列出 14 种材料且无校验错误；
  保存后磁盘文件含 1 条材料快照；全新进程重新打开后材料、质量与来源完全一致；
  两阶段 `consoleErrors` 均为空。

### 已知限制

- 体积与表面积是**参数化定义的解析计算结果**，不是精确 B-rep 结果；
  界面已明确标注，阶段 8 接入几何内核后替换实现。
- 三角网格实测值与解析值存在离散偏差（球体约 0.1%），界面如实给出偏差百分比。
- 材料库为随程序分发的只读数据文件，暂不支持界面编辑与自定义材料。
- 未实现 STL / OBJ 导入导出，保留到几何交换阶段统一实现。
- 材料参数为教学用途的典型值，不得作为实际工程安全认证依据。

## [0.6.0] — 阶段 6：撤销、重做和命令系统

### 新增

- 核心层 `src/core/history/`：
  - `command.ts`：`Command` 接口与 `CommandContext`，命令只依赖最小文档上下文。
  - `history.ts`：`CommandHistory`，撤销栈 + 重做栈的线性历史，容量上限 100 条。
  - `commands/createObjectCommand.ts`：创建对象命令（写入 + 选中新对象，撤销时移除并恢复原选中）。
  - `commands/deleteObjectCommand.ts`：删除对象命令（撤销时按原位置插回）。
  - `commands/transformObjectCommand.ts`：变换命令，支持按分组合并连续拖拽。
  - `commands/updateParametersCommand.ts`：尺寸参数命令。
  - `commands/renameObjectCommand.ts`、`commands/setVisibilityCommand.ts`：
    重命名与显隐切换命令，补齐历史覆盖面。
- 应用服务 `src/modules/history/historyService.ts`：界面层登记与回退文档修改的唯一入口，
  持有历史栈实例并把只读快照同步到状态存储。
- 状态存储 `src/stores/historyStore.ts`：历史快照（可撤销 / 可重做、待回退命令名称、两侧深度）。
- 命令可用性 `src/core/commands/availability.ts`：区分「功能未实现」与「当前无可回退内容」。
- 脚本 `scripts/verify-history.cjs`：Electron 离屏实机验证脚本，
  真实完成「创建 → 改尺寸 → 删除 → 撤销 → 重做」闭环，输出截图与报告。
- 文档：新增 ADR-0008（可撤销命令系统与撤销 / 重做历史栈），
  更新架构、需求、API、数据格式与测试计划。

### 变更

- `useDocumentStore` 新增 `replaceObjects`：命令系统按对象 ID 精确回写文档的统一入口，
  替换后若选中对象已不存在会同步清理选中状态。
- `modelingService` 创建与复制、`selectionService` 改参数 / 改变换 / 重命名 /
  删除 / 显隐，全部改为经可撤销命令执行。
- 模型树的显隐开关改走 `selectionService`，因此隐藏 / 显示同样可以撤销。
- `ViewportEngine` 派发 TransformControls 的 `mouseDown` / `mouseUp`，
  一次拖拽内的连续回写合并为一步历史。
- 命令 `edit.undo`（Ctrl+Z）、`edit.redo`（Ctrl+Y）由「未实现」转为「已实现」；
  工具栏与菜单栏的按钮在没有可回退内容时真正禁用，并提示「没有可撤销的操作」。
- `projectService` 新建工程与打开工程时清空历史；保存工程时保留历史。
- 版本号升级到 0.6.0，新增 `npm run capture:history` 实机验证入口。

### 修复

- 阶段 3 ~ 5 的编辑与删除此前无法回退，现在全部可撤销、可重做。
- 删除对象后若历史中的其他命令仍引用该对象，撤销会给出明确错误，
  不会把文档改成一个不一致的状态。

### 测试

- 新增 4 个测试文件、42 个用例（历史栈、命令类、历史服务、撤销重做交互），
  并更新命令注册表与快捷键的既有用例。
- 全量：38 个测试文件、240 个用例全部通过；lint、typecheck、format:check、build 全部通过。
- 实机验证：真实 Electron 进程完成闭环——初始撤销 / 重做按钮均禁用；
  创建后撤销启用、重做禁用；宽度 300 → Ctrl+Z 恢复 100 → Ctrl+Y 恢复 300；
  删除后撤销完整恢复对象与尺寸；历史耗尽后撤销禁用、重做可用；
  全程 `consoleErrors` 与 `consoleMessages` 均为空。

### 已知限制

- 撤销 / 重做历史不写入工程文件，也不跨会话保留：重启应用后无法撤销。
- 属性面板的连续提交不合并为一步（保持「撤销一次只回退最后一次修改」），
  只有一次连续拖拽会合并为一步。
- 历史栈容量上限为 100 条，超出后丢弃最早的一条。
- 撤销 / 重做后工程会被标记为存在未保存修改（保守策略，避免漏保存）。
- 本阶段仍是 Three.js 三角网格近似，不是精确 B-rep 几何内核。
- 离屏验证脚本为人工验收工具，依赖 Chromium 软件渲染，不代表真实显卡下的帧率表现。

## [0.5.0] — 阶段 5：项目保存与打开

### 新增

- 核心层 `src/core/project/`：
  - `schema.ts`：`.em3d` 文件结构（manifest + document）、版本与扩展名常量。
  - `serializer.ts`：工程文档序列化（深拷贝）、JSON 解析、默认文件名推导。
  - `validator.ts`：结构与数值合法性校验，缺字段、ID 重复、参数越界等逐项报错。
  - `migrations.ts`：版本迁移链（v0.9 扁平日历文档 → v1.0），未来版本明确拒绝。
  - `index.ts`：`loadProjectFile` 串起「解析 → 迁移 → 校验」。
- 主进程 `electron/ipc/projectFile.ts`：原子写入、打开 / 保存对话框、
  最近工程列表、自动保存槽位、未保存更改确认框。
- 主进程 `electron/ipc/project.ts`：工程文件相关 IPC 处理器（入参做类型检查）。
- 主进程 `electron/ipc/windowClose.ts`：关闭确认流程（有未保存修改时先问渲染进程）。
- 应用服务 `src/modules/project/projectService.ts`：新建、保存、另存为、打开、
  自动保存、恢复、未保存确认的统一入口。
- 状态存储 `src/stores/projectStore.ts`：最近工程列表、工程创建时间、待恢复内容。
- 界面：菜单栏「文件」新增「最近工程」列表与「清除最近工程列表」；
  状态栏显示当前文件名与未保存标记；窗口标题同步工程名与修改状态；
  新增自动保存恢复对话框。
- 命令：`file.new`（Ctrl+N）、`file.open`（Ctrl+O）、`file.save`（Ctrl+S）、
  `file.saveAs`、`file.clearRecent` 转为已实现。
- 脚本 `scripts/verify-project.cjs`：以两个真实 Electron 进程完成
  「保存 → 关闭 → 重新打开」闭环验证，输出截图与报告。
- 测试辅助 `tests/helpers/fakeDesktopBridge.ts`、`tests/helpers/projectFixtures.ts`。
- 文档：新增 ADR-0007（工程文件持久化与原子写入），更新架构、需求、API、数据格式与测试计划。

### 变更

- `useDocumentStore` 新增 `currentFilePath`、`markDirty`、`markSaved`、
  `loadDocument`；载入工程时整体替换文档并清空选中状态。
- preload 新增 `project` 受控 API 与窗口关闭确认通道。
- `useUiStore` 的对话框类型新增 `recovery`。
- 工程文件格式文档从「规划中」更新为已实现，并补充版本迁移与写入约定。

### 修复

- 保存过程中继续修改文档不会污染已生成的文件内容（序列化输出深拷贝）。
- 打开损坏文件、版本不兼容或字段缺失时不再可能破坏当前工程：任一环节失败都保持原文档。
- 自动保存不再可能覆盖用户手动保存的文件：副本写入用户数据目录，与手动保存路径分离。
- 关闭窗口时若有未保存修改，现在会先确认，避免误丢数据。

### 测试

- 新增 7 个测试文件、56 个用例（序列化、校验、迁移、载入、工程服务、文档状态、
  工程文件界面流程），并更新命令注册表、菜单栏与快捷键的既有用例。
- 全量：34 个测试文件、197 个用例全部通过；lint、typecheck、format:check、build 全部通过。
- 实机验证：两个真实 Electron 进程完成闭环——保存后磁盘文件为 1510 字节、
  `schemaVersion=1.0`、对象数 2、长方体宽度 300；新进程启动时「0 个对象」，
  打开后恢复「2 个对象」，选中长方体读回宽度 300；自动保存后手动文件内容与
  修改时间均未改变；损坏文件给出含位置信息的明确错误且原模型完好；
  关闭窗口弹出未保存确认框；两阶段 `consoleErrors` 均为空。

### 已知限制

- 撤销 / 重做尚未实现（阶段 6），阶段 4 的编辑与删除暂时无法回退。
- 自动保存间隔固定为 60 秒，暂不支持用户自定义。
- 最近工程列表固定保留 10 条，暂不支持置顶、重命名或删除单项。
- 工程文件目前只保存文档内容，几何数据、材料快照、网格与求解结果仍待后续阶段加入。
- 本阶段仍是 Three.js 三角网格近似，不是精确 B-rep 几何内核。
- 离屏验证脚本为人工验收工具，依赖 Chromium 软件渲染，不代表真实显卡下的帧率表现。

## [0.4.0] — 阶段 4：选择、变换和属性编辑

### 新增

- 领域层 `src/core/modeling`：
  - `updateParametersCommand.ts`：基础几何体参数更新命令（纯函数），合并后整体校验。
  - `updateTransformCommand.ts`：变换更新命令与 `clampTransform` 夹取函数。
- 核心类型 `src/core/types/viewport.ts`：变换工具模式 `TransformMode`。
- 应用服务 `src/modules/selection/selectionService.ts`：选择、清除、改参数、改变换、
  重命名与删除的统一入口，非法输入返回明确错误且不写入文档。
- 拾取计算 `src/engines/renderer/picking.ts`：屏幕坐标换算与射线拾取纯函数。
- 引擎能力：`ViewportEngine` 接入 TransformControls（移动 / 旋转 / 缩放手柄）、
  左键点击拾取、悬停高亮与选中绑定；`ModelLayer` 增加选中 / 悬停高亮与可见网格拾取集。
- 界面：视口右上角新增「移动 / 旋转 / 缩放」变换工具按钮；
  属性面板支持编辑名称、尺寸、位置、旋转与缩放，并提供「删除对象」按钮；
  模型树选中节点与属性面板保持同步。
- 命令：`edit.delete`（Delete）、`edit.duplicate`、`edit.clearSelection`（Escape）转为已实现；
  工具栏新增「复制」「删除」按钮。
- 脚本 `scripts/verify-selection.cjs`：Electron 离屏实机验证脚本，
  真实拾取模型、修改属性并删除对象，输出截图与报告。
- 文档：新增 ADR-0006（选择拾取与变换编辑机制），更新架构、需求、API 与测试计划。

### 变更

- `useDocumentStore` 新增 `updateObjectParameters`、`updateObjectTransform`、`setObjectName`、
  `removeObject`；`selectObject` 对不存在的 ID 按清除处理，删除对象时同步清理选中状态。
- `useUiStore` 新增 `transformMode`，重置布局时一并复位。
- 视口交互提示更新为「左键点击选择 · 拖动旋转 · 中键/右键平移 · 滚轮缩放」。
- 菜单栏按 Esc 关闭菜单时阻止默认行为，避免与「清除选择」快捷键同时触发。

### 修复

- 拾取与相机旋转抢占左键：位移不超过 5 px 视为点击选择，超过阈值视为拖动旋转，两者共存。
- 变换手柄可能拖出 0 缩放：手柄回写前先夹取到合法区间，属性面板手工输入则拒绝并提示。
- 删除对象后属性面板仍引用旧对象：删除与选择清理合并为同一次状态更新。
- 属性面板改为可编辑输入后，既有测试断言同步更新为 `toHaveValue`，断言强度不变。

### 测试

- 新增 6 个测试文件、35 个用例（参数更新命令、变换更新命令、拾取、选择服务、
  视口选择与变换、选择编辑组件流程），并更新模型图层与建模流程的既有用例。
- 全量：27 个测试文件、137 个用例全部通过；lint、typecheck、format:check、build 全部通过。
- 实机验证：点击空白清除选择、点击模型重新拾取、宽度 100 → 300 后适配距离由 189.1 mm
  变为 499.1 mm（几何真实变化）、删除后绘制调用降为 2 次，`consoleErrors` 为空。

### 已知限制

- 撤销 / 重做尚未实现（阶段 6），本阶段的编辑与删除暂时无法回退。
- 变换手柄拖动期间每帧回写文档，会触发一次视口组件重渲染；对象规模增大后需要节流。
- 负缩放（镜像）、阵列与顶点级编辑仍未开放（阶段 7、阶段 8）。
- 本阶段仍是 Three.js 三角网格近似，不是精确 B-rep 几何内核。
- 离屏验证脚本为人工验收工具，依赖 Chromium 软件渲染，不代表真实显卡下的帧率表现。

## [0.3.0] — 阶段 3：基础几何体创建

### 新增

- 领域层 `src/core/modeling`：
  - `primitiveSpecs.ts`：四种基础几何体的默认值、取值范围、显示名称与参数校验。
  - `primitiveExtents.ts`：名义半尺寸计算与新对象的自动排布位置。
  - `createPrimitiveCommand.ts`：几何体创建命令（纯函数），负责唯一 ID、自动命名与参数校验。
- 应用服务 `src/modules/modeling/modelingService.ts`：界面层创建模型对象的唯一入口，
  写入工程文档、选中新对象并返回结构化结果。
- 计算引擎层 `src/engines/geometry/primitiveGeometry.ts`：按类型与参数构建 Three.js 几何体。
- 显示图层 `src/engines/renderer/modelLayer.ts`：文档对象到显示网格的增量同步，
  按 ID 复用网格，参数变化时重建几何体，显隐跟随文档。
- 界面：工具栏新增「长方体 / 球体 / 圆柱体 / 圆锥体」按钮组；
  模型树显示真实对象并提供逐个显隐开关；属性面板显示类型、几何参数与变换信息。
- 脚本 `scripts/verify-modeling.cjs`：Electron 离屏实机验证脚本，
  真实点击工具栏创建四种几何体，读取模型树、属性面板与视口 HUD 数据并输出截图与报告。
- 文档：新增 ADR-0005（基础几何体建模与视口同步机制），更新架构、需求、API 与测试计划。

### 变更

- 核心类型 `ModelObject` 拆分为 `PrimitiveModelObject` 与 `GenericModelObject` 判别联合，
  基础几何体参数按类型细分，不再依赖无约束的 `Record`。
- 移除阶段 2 的测试立方体，场景内容完全来自工程文档。
- `useDocumentStore` 新增 `addObject`、`setObjectVisibility`、`toggleObjectVisibility`；
  `addObject` 在 ID 重复时抛出错误，不写入文档。
- 「重置视角」在有模型内容时使用标准观察方向并自动框住内容，
  避免模型创建在原点之外后重置视角看不到任何东西。

### 修复

- 创建多个对象时全部堆叠在原点导致无法区分：新对象按已有对象占位沿 +X 依次排开，
  并落在网格平面上。
- 阶段 2 的测试立方体与阶段 3 的真实模型同时出现在场景中造成混淆。

### 测试

- 新增 5 个测试文件、25 个用例（几何体规格、名义尺寸、创建命令、建模服务、模型图层、
  以及工具栏到模型树的端到端创建流程）。
- 全量：21 个测试文件、94 个用例全部通过；lint、typecheck、build 全部通过。
- 实机验证：4 种几何体创建成功，模型树与属性面板同步，绘制调用由 2 增至 6、
  三角面 3276，隐藏对象后绘制调用降为 5，`consoleErrors` 为空。

### 已知限制

- 本阶段使用 Three.js 三角网格近似表达基础几何体，不是精确 B-rep 几何内核；
  体积、表面积与质量等精确计算需等到阶段 8。
- 新建对象使用规格默认尺寸，界面尚未开放自定义尺寸输入（属性编辑在阶段 4）。
- 模型树选择已可用，但视口内尚未支持拾取选择与直接变换（阶段 4）。
- 离屏验证脚本为人工验收工具，依赖 Chromium 软件渲染，不代表真实显卡下的帧率表现。

## [0.2.0] — 阶段 2：Three.js 三维视口

### 新增

- 计算引擎层 `src/engines/renderer`：Three.js 场景、PerspectiveCamera、WebGLRenderer、
  环境光与方向光、网格辅助线、XYZ 坐标轴、OrbitControls 与测试立方体。
- `ViewportEngine`：统一管理渲染循环、容器尺寸自适应与全部 GPU 资源释放；
  渲染表面通过 `RendererSurface` 接口抽象，单元测试可注入替身。
- 应用服务 `src/modules/viewport/viewportController.ts`：界面与命令层操作视口的唯一入口。
- 视图类命令：重置视角（Home）、适配模型、显示/隐藏网格、显示/隐藏坐标轴。
- 视口 HUD：实时显示帧率、绘制调用、三角面数量、相机坐标与相机到目标距离。
- 状态栏「坐标」字段显示真实相机坐标（未启动视口时显示占位符）。
- 状态提示新增 `success` 色调，成功与失败反馈用不同颜色区分。
- `scripts/verify-viewport.cjs`：Electron 离屏实机验证脚本，驱动真实指针与滚轮事件，
  读取 HUD 数据、收集控制台错误并输出截图与 JSON 报告。
- 依赖：three 0.187.0、@types/three 0.187.0。
- 测试：新增 5 个测试文件、28 个用例（引擎、相机计算、控制器、视口组件）。
- 文档：新增 ADR-0004（视口渲染引擎与 React 生命周期边界），更新架构、需求、API 与测试计划。

### 修复

- 坐标轴与网格中心线处于同一深度平面导致的闪烁：坐标轴抬升 0.2 mm。
- 浅色主题下测试模型偏暗：调整浅色主题模型配色。
- 浅色主题下三维场景未同步换肤：视口配色随界面主题切换。
- 测试输出噪声：jsdom 环境固定画布上下文为 null，并过滤 Three.js 的预期错误日志。

### 已知限制

- 视口中的立方体是阶段 2 的测试对象，阶段 3 起由真实模型对象替代。
- 左键当前用于旋转视图，阶段 4 起将切换为对象拾取选择。
- 离屏验证脚本为人工验收工具，依赖 Chromium 软件渲染，不代表真实显卡下的帧率表现。

## [0.1.0] — 阶段 1：主界面骨架

### 新增

- Electron + React + TypeScript + Vite 桌面应用骨架（主进程 / preload / 渲染进程隔离）。
- 六大界面区域：菜单栏、工具栏、模型树、三维视口容器、属性面板、状态栏。
- 统一设计 token（深色 / 浅色主题）与组件级样式。
- 命令注册表：`src/core/commands/registry.ts` 统一登记命令、状态与计划阶段。
- 全局快捷键调度：快捷键与命令注册表同源；未实现的命令按下后给出明确提示而非静默失败。
- Zustand 状态存储：`useUiStore`（界面状态）、`useDocumentStore`（文档状态）。
- 面板拖拽缩放与显示/隐藏。
- Vitest 单元测试与组件测试共 10 个文件、31 个用例。
- 项目文档：README、架构、需求、数据格式、API、测试计划、AI 协作约定、决策记录。

### 修复（阶段 1 评审）

- 消除 `electron/ipc/types.ts` 与 `documentStore` 中的死代码，属性面板改为复用统一选择器。
- 修正菜单下拉的 ARIA 结构为 `ul[role=menu] > li[role=none] > button[role=menuitem]`。
- 生产模式增加页面导航白名单，禁止跳转到 `file://` 之外地址。
- 主进程增加启动日志，输出应用版本与运行模式。

### 已知限制

- 三维视口当前为占位容器，Three.js 场景在阶段 2 接入。
- 菜单栏中标注「未实现」的命令将在后续阶段逐步替换为真实功能。
