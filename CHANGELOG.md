# 变更日志

本文件记录 EasyModel 3D 的显著变更，格式参考 Keep a Changelog。

## [0.1.0] — 阶段 1：主界面骨架

### 新增

- Electron + React + TypeScript + Vite 桌面应用骨架（主进程 / preload / 渲染进程隔离）。
- 六大界面区域：菜单栏、工具栏、模型树、三维视口容器、属性面板、状态栏。
- 统一设计 token（深色 / 浅色主题）与组件级样式。
- 命令注册表：`src/core/commands/registry.ts` 统一登记命令、状态与计划阶段。
- Zustand 状态存储：`useUiStore`（界面状态）、`useDocumentStore`（文档状态）。
- 面板拖拽缩放与显示/隐藏。
- Vitest 单元测试与组件测试共 8 个文件、23 个用例。
- 项目文档：README、架构、需求、数据格式、API、测试计划、AI 协作约定、决策记录。

### 已知限制

- 三维视口当前为占位容器，Three.js 场景在阶段 2 接入。
- 菜单栏中标注「未实现」的命令将在后续阶段逐步替换为真实功能。
