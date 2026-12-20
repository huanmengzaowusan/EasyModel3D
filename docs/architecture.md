# 架构说明

## 1. 分层

```text
EasyModel 3D
├── 桌面应用层        electron/main.ts、electron/preload.ts、electron/ipc/
├── 用户界面层        src/components/
├── 应用服务层        （规划中，阶段 3 起引入 ModelingService 等）
├── 核心领域层        src/core/（类型、命令注册表、IPC 契约）
├── 计算引擎层        src/engines/（规划中，阶段 2 引入 Three.js 渲染器）
└── 数据层            src/stores/ + 工程文件（阶段 5 引入）
```

## 2. 进程与安全边界

- 渲染进程：`contextIsolation: true`、`nodeIntegration: false`，无法访问 Node.js API。
- 主进程与渲染进程之间只通过 preload 暴露的 `window.em3d` 受控 API 通信。
- IPC 通道名集中在 `electron/ipc/channels.ts`，主进程在 `electron/ipc/index.ts` 统一注册。
- 外部链接统一交给系统浏览器，应用窗口禁止新开窗口与页面跳转。

> 说明：`sandbox` 关闭是刻意选择，原因是沙箱化的 preload 无法 require 本地模块，
> 会导致 IPC 通道常量无法复用单一来源。渲染进程本身仍然被隔离，不具备 Node 权限。
> 详见 [ADR-0001](decisions/ADR-0001-进程隔离与-preload-实现.md)。

## 3. 状态管理

| Store              | 职责                                       | 持久化                         |
| ------------------ | ------------------------------------------ | ------------------------------ |
| `useUiStore`       | 面板显隐与宽度、当前工具、主题、状态栏文案 | localStorage（面板布局与主题） |
| `useDocumentStore` | 工程文档、选中对象 ID、修改标记            | 否（阶段 5 引入工程文件）      |

界面状态与文档状态分离：UI 布局变化不会污染工程数据，工程数据变化也不会影响布局。

## 4. 命令体系

所有可触发动作必须先在 `src/core/commands/registry.ts` 注册，菜单与工具栏只引用命令 ID。

- `status: 'implemented'`：界面可点击，并在 `App.tsx` 的 `runCommand` 中分发。
- `status: 'planned'`：界面禁用并标注「未实现」，同时提示计划实现阶段。

这样可以保证「没有功能的按钮不会伪装成可用功能」，也避免菜单、工具栏与快捷键三处重复维护。

## 5. 目录职责

```text
src/
├── main/          渲染进程入口与根组件
├── components/    按区域划分的界面组件，组件内自带样式文件
├── core/
│   ├── types/     领域类型（文档、模型对象）
│   ├── commands/  命令注册表
│   └── ipc/       渲染进程访问桌面能力的入口
├── stores/        Zustand 状态
├── styles/        设计 token 与全局样式
└── types/         全局类型声明（Electron 桥接契约）
```

## 6. 设计规范

- 所有颜色、间距、字体、尺寸、层级定义在 `src/styles/tokens.css`，组件不得硬编码色值。
- 深色主题为默认值，浅色主题通过 `[data-theme="light"]` 覆盖同名 token。
- 图标统一使用 Lucide React，尺寸 12 / 14 / 16 px 三档。

## 7. 后续阶段规划

- 阶段 2：`src/engines/renderer` 承载 Three.js 场景，React 组件只负责生命周期。
- 阶段 3：`src/modules/modeling` 提供 ModelingService，工具栏不得直接操作 Three.js 场景。
- 阶段 5：`src/modules/project` 提供工程序列化与文件读写。
- 阶段 8：所有几何内核调用经 `GeometryKernelAdapter`，UI 组件不得直连内核 API。
