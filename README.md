# EasyModel 3D

面向初学者、学生与工程学习者的轻量级三维 CAD/CAE 建模软件。
项目按阶段推进：先完成可验证的三维建模 MVP，再逐步引入参数化 CAD 与 CAE。

> 当前版本：**v0.1.0 — 阶段 1：主界面骨架**。
> 本阶段交付的是完整可运行的桌面界面骨架，尚未包含三维场景与建模功能。

## 技术栈

| 层级     | 技术                       | 说明                                           |
| -------- | -------------------------- | ---------------------------------------------- |
| 桌面外壳 | Electron 45                | Windows 桌面窗口、preload 受控 IPC             |
| UI       | React 19 + TypeScript 5.9  | 菜单栏、工具栏、模型树、视口、属性面板、状态栏 |
| 构建     | Vite 8                     | 渲染进程开发服务器与生产构建                   |
| 状态管理 | Zustand 5                  | 界面状态与文档状态分离                         |
| 图标     | Lucide React               | 统一图标规范                                   |
| 测试     | Vitest 5 + Testing Library | 单元测试与组件测试                             |
| 质量     | ESLint 10 + Prettier 3     | 代码检查与格式化                               |

尚未引入（对应后续阶段）：Three.js（阶段 2）、OpenCascade.js（阶段 8）、Gmsh（阶段 9）、CalculiX（阶段 10）。

## 环境要求

- Windows 10/11 x64
- Node.js 20 及以上（开发使用 v24.16.0）
- npm 10 及以上（开发使用 11.20.0）
- Git（可选，仅用于版本管理）

## 快速开始

```bash
npm install          # 安装依赖
npm run dev          # 开发模式：Vite 开发服务器 + Electron 窗口
npm start            # 生产构建后启动桌面应用
```

> Windows PowerShell 下若 `npm` 被执行策略拦截，请改用 `npm.cmd`。

## 常用命令

| 命令                    | 作用                                       |
| ----------------------- | ------------------------------------------ |
| `npm run dev`           | 开发模式启动（渲染进程热更新 + Electron）  |
| `npm run build`         | 生产构建（渲染进程 + 主进程）              |
| `npm start`             | 构建并启动桌面应用                         |
| `npm run typecheck`     | 三套 tsconfig 的类型检查                   |
| `npm run lint`          | ESLint 检查                                |
| `npm run format`        | Prettier 格式化                            |
| `npm test`              | 运行 Vitest 测试                           |
| `npm run test:coverage` | 测试覆盖率报告                             |
| `npm run verify`        | lint + typecheck + test + build 一体化校验 |
| `npm run capture`       | 构建并截取界面截图到 `screenshots/`        |

## 目录结构

```text
EasyModel3D/
├── electron/                  # Electron 主进程、preload 与 IPC 通道
│   ├── main.ts
│   ├── preload.ts
│   └── ipc/
├── src/
│   ├── main/                  # 渲染进程入口（App、main.tsx）
│   ├── components/            # 界面组件（MenuBar/Toolbar/ModelTree/...）
│   ├── core/                  # 领域类型与命令注册表
│   ├── stores/                # Zustand 状态（界面状态、文档状态）
│   ├── styles/                # 设计 token 与全局样式
│   └── types/                 # 渲染进程类型声明
├── scripts/                   # 构建与验收辅助脚本
├── tests/
│   ├── unit/
│   └── components/
├── docs/                      # 架构、需求、数据格式、API、测试计划、决策记录
└── screenshots/                # 阶段验收截图
```

## 当前阶段功能

已实现：

- 六大区域完整布局：菜单栏、工具栏、模型树、三维视口容器、属性面板、状态栏。
- 统一设计 token（颜色 / 间距 / 字体 / 尺寸 / 层级），支持深色与浅色主题。
- 左右面板可拖拽调整宽度，也可通过视图菜单隐藏或恢复。
- 命令注册表统一管理菜单与工具栏动作；未实现的功能显式禁用并标注「未实现」。
- 已实现命令：显示/隐藏模型树、显示/隐藏属性面板、重置布局、切换主题、退出、关于、键盘快捷键。
- 全局快捷键：F1 打开快捷键说明，Ctrl+0 重置布局；
  Ctrl+N / Ctrl+O / Ctrl+S / Ctrl+Z / Ctrl+Y 已绑定，尚未实现的命令按下后在状态栏提示计划阶段，不静默失败。
- 模型树按实体 / 草图 / 特征 / 网格分类展示真实文档数据，无数据时显示明确空状态。
- 状态栏显示状态、单位、选中对象数量与桌面运行时版本。

未实现（已在界面中明确标注）：

- 新建 / 打开 / 保存工程（阶段 5）
- 撤销 / 重做（阶段 6）
- 长方体 / 球体 / 圆柱体 / 圆锥体创建（阶段 3）
- 草图 / 拉伸 / 切除（阶段 3、阶段 8）
- 三维场景、相机控制、网格与坐标轴（阶段 2）
- 材料、网格与求解（阶段 7、阶段 9、阶段 10）

## 文档

- [架构说明](docs/architecture.md)
- [需求与版本范围](docs/requirements.md)
- [工程文件格式](docs/data-format.md)
- [模块接口约定](docs/api.md)
- [测试计划](docs/test-plan.md)
- [AI 协作约定](docs/ai-development-guide.md)
- [变更日志](CHANGELOG.md)

## 免责声明

本软件用于教学与学习用途。未经充分验证的计算结果不得作为实际工程安全认证依据。
