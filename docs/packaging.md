# 打包与发布策略（阶段 12）

> 文档版本：1.0（2026-12-20）
> 适用版本：EasyModel 3D 1.0.0 及以后

本文档描述 EasyModel 3D 的 Windows 安装包构建流程、外部求解器的打包策略、
离线运行验证以及发布前检查清单。

## 1. 构建与打包流程

### 1.1 命令

```bash
npm install        # 安装依赖（首次）
npm run verify     # lint + typecheck + format:check + test + build，发布前必须全绿
npm run dist       # 构建 + electron-builder 生成 NSIS 安装包
```

产物输出到 `release/`：

- `EasyModel3D-Setup-<version>.exe`：NSIS 安装包（x64）；
- `release/win-unpacked/`：免安装目录版，可用于快速冒烟验证。

### 1.2 打包内容

安装包（asar）内只包含：

- `dist/**`：渲染层（Vite 产物，含 OpenCascade WASM）与主进程（tsc 产物）；
- `package.json`、`LICENSE`、`docs/third-party-licenses.md`。

**明确排除 `node_modules`**：主进程只依赖 Electron 与 Node 内置模块
（`electron`、`node:fs`、`node:path` 等，已通过编译产物 grep 核实），
渲染层依赖全部由 Vite 打进 `dist/renderer`，因此运行时不需要
node_modules。排除后安装包体积约减半（opencascade.js 的 WASM 约 63 MB，
以 Vite 资产形式只随 dist 打包一份）。

### 1.3 安装包行为

- 允许用户选择安装目录（`oneClick: false`）；
- 创建桌面与开始菜单快捷方式；
- 安装时展示 MIT 许可证文本。

## 1.4 安装包分发（GitHub Releases）

安装包约 130 MB，**超过 GitHub 仓库单文件 100 MB 硬上限**，因此：

- `release/` 整个目录在 `.gitignore` 中，安装包不进入 Git 历史；
- 安装包作为 **GitHub Release 资产**分发（单文件上限 2 GB）；
- 仓库首页的「Releases」与 README 的下载链接均指向
  `https://github.com/huanmengzaowusan/EasyModel3D/releases/latest`。

两种发布方式：

| 方式   | 触发方式              | 说明                                                                                                      |
| ------ | --------------------- | --------------------------------------------------------------------------------------------------------- |
| 自动化 | 推送 `v<版本号>` 标签 | `.github/workflows/release.yml` 在 windows-latest 上构建 NSIS 安装包、计算 SHA-256，并发布为 Release 资产 |
| 手动   | 本地执行脚本          | `scripts/publish-release.ps1 -Tag v1.1.1`，复用系统凭据管理器中的 GitHub 凭据，不落地明文口令             |

自动化发布依赖 `contents: write` 权限与仓库默认的 `GITHUB_TOKEN`；
若仓库禁止工作流写入，需要在 Settings → Actions 中放开。

每次发布都应附带 `SHA256SUMS.txt`，供下载方核对产物一致性。

## 2. 外部求解器打包策略（不捆绑）

**Gmsh（网格）与 CalculiX（求解）不随安装包分发。**

两者均为 GPL 软件，捆绑再分发会触发 GPL 传染条款；本项目采用
**外部子进程调用**模式（见 ADR-0011、ADR-0012）：

- 应用运行时按顺序检测：用户显式指定路径 → `PATH` 环境变量 →
  常见安装目录（`Program Files/CalculiX` 等）；
- 检测失败时在分析界面给出明确的安装指引，不静默降级、不使用模拟结果；
- 求解在独立临时目录运行，支持取消、超时（默认 300 s）与进程清理；
- 用户需自行安装 Gmsh 与 CalculiX 并加入 `PATH`。其中 Gmsh 还可在
  「分析 → 前处理」面板中直接填写 `gmsh.exe` 路径；CalculiX 由 `PATH` 与
  常见安装目录自动查找，无需在界面配置。

因此本应用（MIT）与 GPL 求解器之间不构成聚合分发，许可证风险受控。
详见 `docs/third-party-licenses.md`。

**Python 不参与打包**：早期设想的 Python 桥接层未使用——网格与求解均由
主进程直接调用外部可执行文件，应用不依赖用户机器安装 Python。

## 3. 离线运行验证

应用为本地优先设计，运行不依赖网络：

- 渲染层无任何 CDN / 远程资源引用（`index.html` 只加载本地打包产物）；
- 材料库随应用打包（`materials/materials.json`）；
- 最近工程列表、自动保存均存于用户本地应用数据目录。

验证步骤：

1. 断开网络（或使用防火墙阻止应用联网）；
2. 启动安装版应用，执行建模 → 保存 → 打开 → 导出 STEP 流程；
3. 确认无网络错误提示、功能正常。

## 4. 全新 Windows 环境安装检查清单

在未安装 Node.js / 开发工具的干净 Windows 10/11 x64 机器上：

- [ ] 双击 `EasyModel3D-Setup-<version>.exe`，安装向导可正常完成；
- [ ] 桌面与开始菜单出现「EasyModel 3D」快捷方式；
- [ ] 启动应用：主界面六区域完整，三维视口渲染正常（OpenCascade WASM 可加载）；
- [ ] 新建工程 → 创建长方体 → 修改尺寸 → 保存 → 重启应用 → 打开，数据一致；
- [ ] 未安装 Gmsh/CalculiX 时，分析功能给出明确安装指引（不崩溃、不假装求解）；
- [ ] 安装 Gmsh 与 CalculiX 后，悬臂梁案例可完整跑通网格 → 求解 → 云图；
- [ ] 卸载：控制面板卸载干净，用户数据目录（自动保存、最近工程）行为符合预期。

## 5. 异常退出与文件恢复验证

应用内置自动保存与恢复机制（`RecoveryDialog`）：

1. 建模若干对象后等待自动保存周期完成（状态栏有保存提示）；
2. 通过任务管理器强制结束应用进程（模拟崩溃）；
3. 重新启动应用：应弹出恢复对话框，恢复最近的自动保存内容；
4. 确认恢复后的模型与崩溃前一致；选择"放弃"则回到空文档；
5. 验证手动保存文件（.em3d）在崩溃恢复流程中不被自动保存覆盖破坏
   （原子写入策略，见 ADR-0007）。

## 6. 发布前检查清单

- [ ] `npm run verify` 全绿（lint、typecheck、format:check、全部单元测试、build）；
- [ ] `npm run dist` 成功产出安装包；
- [ ] `release/win-unpacked/EasyModel 3D.exe` 冒烟启动正常；
- [ ] 安装包在全新环境按第 4 节清单验证通过；
- [ ] `docs/third-party-licenses.md` 为最新（`npm run generate-licenses`）；
- [ ] `CHANGELOG.md` 已更新本版本内容；
- [ ] Git 提交并创建版本标签（`v<version>`）。

## 7. 发布记录

| 版本  | 安装包                                | 大小             | SHA-256                                                            | 验证                                                                                                            |
| ----- | ------------------------------------- | ---------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| 1.1.0 | `release/EasyModel3D-Setup-1.1.0.exe` | 132,773,455 字节 | `4D119D548163EEBE0036EE50BDFD72CF0DB1E914E35138A06D9A61802C7BCF59` | `release/win-unpacked/EasyModel 3D.exe` 冒烟启动通过：主窗口标题「未命名工程 - EasyModel 3D」，关闭后无残留进程 |
| 1.1.1 | `release/EasyModel3D-Setup-1.1.1.exe` | 132,774,178 字节 | `AD7B97FC8D5C71AE5FAA2E1411B42F46C6CF47D9F8F7A1236FFEC21A258AB416` | `npm run verify:package` 全部通过（wasm 路径、CSP、产物体积）；`win-unpacked/EasyModel 3D.exe` 冒烟启动通过：主窗口标题「未命名工程 - EasyModel 3D」；已发布为 GitHub Release `v1.1.1` |

> 安装包未做代码签名，校验值仅用于内部核对发布产物是否一致。

## 8. 已知限制

- 分析结果仅用于教学与学习，不作为实际工程安全认证依据；
- 未做代码签名：安装时 SmartScreen 可能提示"未知发布者"，属正常现象；
- 安装包仅在 x64 Windows 上验证，未覆盖 ARM 设备。
