# 变更日志

本文件记录 EasyModel 3D 的显著变更，格式参考 Keep a Changelog。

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
