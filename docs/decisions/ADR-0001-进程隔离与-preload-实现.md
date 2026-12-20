# ADR-0001：主进程与渲染进程隔离，以及 preload 的实现方式

- 状态：已采纳
- 日期：阶段 1

## 背景

Electron 应用必须把桌面能力（文件系统、窗口控制等）放在主进程，渲染进程只负责界面。
设计文档明确要求：主进程与渲染进程必须隔离，使用 preload 与受控 IPC，不得在渲染进程开放 Node.js 全权限。

## 决策

- 渲染进程：`contextIsolation: true`、`nodeIntegration: false`，无 Node.js 权限。
- preload 通过 `contextBridge.exposeInMainWorld('em3d', ...)` 暴露最小 API：
  运行时信息查询与窗口控制。
- IPC 通道名集中在 `electron/ipc/channels.ts`，主进程在 `electron/ipc/index.ts` 统一注册，
  避免通道字符串在多处硬编码。
- `webPreferences.sandbox` 设为 `false`。

## 原因

Electron 的沙箱化 preload 只能 require 内置模块，无法 require 项目内的本地文件。
若保持 `sandbox: true`，preload 就无法复用 `channels.ts`，通道名会被复制成两处字符串常量，
存在漂移风险，并且主进程与渲染进程的通道名可能不一致。

关闭 sandbox 并不等于放开渲染进程：渲染进程依然没有 Node.js 权限（nodeIntegration=false +
contextIsolation=true），preload 暴露的 API 面积也被严格限制在窗口控制与版本查询。

## 后果

- 保持 IPC 通道单一来源，通道常量可被类型检查。
- preload 具备 Node.js require 能力，因此 preload 代码必须视为可信代码并纳入代码评审。
- 若后续需要更严格的隔离，可改为将 preload 打包为单文件（esbuild bundle）后重新开启 sandbox。
