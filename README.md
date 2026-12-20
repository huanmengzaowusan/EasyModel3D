# EasyModel 3D

面向初学者、学生与工程学习者的轻量级三维 CAD/CAE 建模软件。
项目按阶段推进：先完成可验证的三维建模 MVP，再逐步引入参数化 CAD 与 CAE。

> 当前版本：**v0.2.0 — 阶段 2：Three.js 三维视口**。
> 本阶段交付真实可交互的三维场景（旋转 / 缩放 / 平移、网格与坐标轴、适配与重置视角），
> 建模对象创建、选择与属性编辑将在阶段 3、阶段 4 实现。

## 技术栈

| 层级     | 技术                       | 说明                                           |
| -------- | -------------------------- | ---------------------------------------------- |
| 桌面外壳 | Electron 45                | Windows 桌面窗口、preload 受控 IPC             |
| UI       | React 19 + TypeScript 5.9  | 菜单栏、工具栏、模型树、视口、属性面板、状态栏 |
| 构建     | Vite 8                     | 渲染进程开发服务器与生产构建                   |
| 三维显示 | Three.js 0.187             | 场景、相机、灯光、网格、坐标轴、轨道控制器     |
| 状态管理 | Zustand 5                  | 界面状态与文档状态分离                         |
| 图标     | Lucide React               | 统一图标规范                                   |
| 测试     | Vitest 5 + Testing Library | 单元测试与组件测试                             |
| 质量     | ESLint 10 + Prettier 3     | 代码检查与格式化                               |

尚未引入（对应后续阶段）：OpenCascade.js（阶段 8）、Gmsh（阶段 9）、CalculiX（阶段 10）。

## 环境要求

- Windows 10/11 x64
- Node.js 20 及以上（开发使用 v24.16.0）
- npm 10 及以上（开发使用 11.20.0）
- Git（可选，仅用于版本管理）
- 支持 WebGL 的显卡驱动（阶段 2 起三维视口依赖 WebGL）

## 快速开始

```bash
npm install          # 安装依赖
npm run dev          # 开发模式：Vite 开发服务器 + Electron 窗口
npm start            # 生产构建后启动桌面应用
```

> Windows PowerShell 下若 `npm` 被执行策略拦截，请改用 `npm.cmd`。

## 常用命令

| 命令                       | 作用                                         |
| -------------------------- | -------------------------------------------- |
| `npm run dev`              | 开发模式启动（渲染进程热更新 + Electron）    |
| `npm run build`            | 生产构建（渲染进程 + 主进程）                |
| `npm start`                | 构建并启动桌面应用                           |
| `npm run typecheck`        | 三套 tsconfig 的类型检查                     |
| `npm run lint`             | ESLint 检查                                  |
| `npm run format`           | Prettier 格式化                              |
| `npm test`                 | 运行 Vitest 测试                             |
| `npm run test:coverage`    | 测试覆盖率报告                               |
| `npm run verify`           | lint + typecheck + test + build 一体化校验   |
| `npm run capture`          | 构建并截取界面截图到 `screenshots/`          |
| `npm run capture:viewport` | 构建并执行视口实机验证（交互 + 截图 + 报告） |

## 目录结构

```text
EasyModel3D/
├── electron/                  # Electron 主进程、preload 与 IPC 通道
│   ├── main.ts
│   ├── preload.ts
│   └── ipc/
├── src/
│   ├── main/                  # 渲染进程入口（App、main.tsx）
│   ├── components/            # 界面组件（MenuBar/Toolbar/ModelTree/Viewport/...）
│   ├── core/                  # 领域类型与命令注册表
│   ├── engines/renderer/      # Three.js 渲染引擎（场景、相机、控制、资源释放）
│   ├── modules/viewport/      # 视口应用服务
│   ├── stores/                # Zustand 状态（界面状态、文档状态）
│   ├── styles/                # 设计 token 与全局样式
│   └── types/                 # 渲染进程类型声明
├── scripts/                   # 构建与验收辅助脚本
├── tests/
│   ├── unit/
│   ├── components/
│   └── helpers/
├── docs/                      # 架构、需求、数据格式、API、测试计划、决策记录
└── screenshots/                # 阶段验收截图
```

## 当前阶段功能

已实现：

- 六大区域完整布局：菜单栏、工具栏、模型树、三维视口、属性面板、状态栏。
- 真实 Three.js 三维场景：透视相机、抗锯齿渲染、环境光 + 主光 + 补光、
  网格辅助线、XYZ 坐标轴与 60 mm 测试立方体。
- 轨道控制：左键旋转、中键 / 右键平移、滚轮缩放，带阻尼。
- 视图操作：重置视角（Home）、适配模型、网格与坐标轴独立开关，
  可从视口右上角按钮或「视图」菜单触发。
- 视口 HUD 实时显示帧率、绘制调用、三角面数量、相机坐标与相机到目标距离；
  状态栏同步显示真实相机坐标。
- 容器尺寸自适应：`ResizeObserver` 监听视口尺寸，窗口缩放时渲染器与相机宽高比同步。
- 资源生命周期完整：组件卸载时释放渲染循环、事件监听、控制器、几何体、材质与渲染器。
- WebGL 不可用时显示明确错误提示，不静默白屏。
- 统一设计 token（颜色 / 间距 / 字体 / 尺寸 / 层级），支持深色与浅色主题，
  三维场景配色随主题同步切换。
- 命令注册表统一管理菜单与工具栏动作；未实现的功能显式禁用并标注「未实现」。
- 已实现命令：重置视角、适配模型、显示/隐藏网格、显示/隐藏坐标轴、
  显示/隐藏模型树、显示/隐藏属性面板、重置布局、切换主题、退出、关于、键盘快捷键。
- 全局快捷键：F1 打开快捷键说明，Ctrl+0 重置布局，Home 重置视角；
  Ctrl+N / Ctrl+O / Ctrl+S / Ctrl+Z / Ctrl+Y 已绑定，尚未实现的命令按下后在状态栏提示计划阶段，不静默失败。

未实现（已在界面中明确标注）：

- 长方体 / 球体 / 圆柱体 / 圆锥体创建（阶段 3）
- 对象选择、变换与属性编辑（阶段 4）
- 新建 / 打开 / 保存工程（阶段 5）
- 撤销 / 重做（阶段 6）
- 草图 / 拉伸 / 切除（阶段 3、阶段 8）
- 材料、网格与求解（阶段 7、阶段 9、阶段 10）

## 文档

- [架构说明](docs/architecture.md)
- [需求与版本范围](docs/requirements.md)
- [工程文件格式](docs/data-format.md)
- [模块接口约定](docs/api.md)
- [测试计划](docs/test-plan.md)
- [AI 协作约定](docs/ai-development-guide.md)
- [决策记录](docs/decisions/)
- [变更日志](CHANGELOG.md)

## 免责声明

本软件用于教学与学习用途。未经充分验证的计算结果不得作为实际工程安全认证依据。
