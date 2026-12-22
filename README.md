<div align="center">
  <img src="docs/images/logo.png" alt="EasyModel 3D" width="128" />
  <h1>EasyModel 3D</h1>
  <p><b>面向初学者、学生与工程学习者的轻量级三维 CAD / CAE 建模软件</b></p>
  <p>三维建模 → 参数化 CAD → 材料与工程属性 → 有限元前处理 → CalculiX 静力学求解 → 结果云图与报告导出</p>
  <p>当前版本 <b>v1.1.1</b> ｜ 工程文件 <code>.em3d</code> schema <b>1.3</b> ｜ Windows 10/11 x64</p>
</div>

<div align="center">

[![Release](https://img.shields.io/github/release/huanmengzaowusan/EasyModel3D?label=Release&color=green)](https://github.com/huanmengzaowusan/EasyModel3D/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/huanmengzaowusan/EasyModel3D/total?label=Downloads&color=green)](https://github.com/huanmengzaowusan/EasyModel3D/releases)
[![Stars](https://img.shields.io/github/stars/huanmengzaowusan/EasyModel3D?label=Stars&color=gold)](https://github.com/huanmengzaowusan/EasyModel3D/stargazers)
[![Forks](https://img.shields.io/github/forks/huanmengzaowusan/EasyModel3D?label=Forks&color=blue)](https://github.com/huanmengzaowusan/EasyModel3D/network/members)
[![Issues](https://img.shields.io/github/issues/huanmengzaowusan/EasyModel3D?label=Issues&color=orange)](https://github.com/huanmengzaowusan/EasyModel3D/issues)
[![License](https://img.shields.io/github/license/huanmengzaowusan/EasyModel3D?label=License&color=blue)](LICENSE)
[![Windows](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D6?logo=windows&logoColor=white)](https://github.com/huanmengzaowusan/EasyModel3D/releases/latest)

[![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)](https://www.electronjs.org)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Three.js](https://img.shields.io/badge/Three.js-0.187-000000?logo=three.js&logoColor=white)](https://threejs.org)
[![OpenCascade](https://img.shields.io/badge/OpenCascade.js-1.1.1-BA0C2FF?logo=openstack&logoColor=white)](https://github.com/kovacsv/occt-import-js)

</div>

---

## 预览

<p align="center">
  <img src="docs/images/demo.gif" alt="EasyModel 3D 交互演示" width="880" />
</p>

> 演示为真实运行的软件录制：几何体、内核体积、材料数据均来自实际计算，非示意图。

---

## 能力概览

一条完整链路，从「拉一个盒子」到「拿到应力云图」，每一步都能跑通。

| 模块           | 能力                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------- |
| **基础建模**   | 四种基本体、模型树、视口拾取与变换、属性编辑、撤销 / 重做                                 |
| **参数化 CAD** | OpenCascade.js 精确 B-rep、二维草图与 12 种约束、拉伸 / 旋转特征、布尔运算、STEP 导入导出 |
| **工程管理**   | `.em3d` 原子写入、schema 迁移链、自动保存与恢复、最近工程列表                             |
| **工程属性**   | 14 种内置材料（带单位、来源与适用范围）、体积 / 表面积 / 质量 / 重心                      |
| **CAE 前处理** | Gmsh 网格生成、Tet4 质量统计、固定约束 / 集中力 / 压力、多分析工况管理                    |
| **静力学求解** | CalculiX 真实求解（超时 / 取消 / 退出码校验）、FRD 解析、位移与 von Mises 云图            |
| **结果管理**   | 结果随工程持久化、签名判定有效性、求解历史与双结果对比、CSV / Markdown 报告导出           |

**38 个菜单命令全部为「已实现」**，工程文件 `.em3d` schema **1.3**。
分析结果来自真实求解器输出，不使用模拟、随机或估算数据冒充计算结果。

---

## 界面一览

<table>
  <tr>
    <td width="50%"><img src="docs/images/hero.png" alt="主界面与模型树" /></td>
    <td width="50%"><img src="docs/images/transform.png" alt="视口拾取与变换" /></td>
  </tr>
  <tr>
    <td align="center"><b>建模与模型树</b></td>
    <td align="center"><b>拾取、移动 / 旋转 / 缩放</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/materials.png" alt="材料分配与工程属性" /></td>
    <td width="50%"><img src="docs/images/material-library.png" alt="内置材料库" /></td>
  </tr>
  <tr>
    <td align="center"><b>材料分配与质量计算</b></td>
    <td align="center"><b>14 种内置材料（含来源标注）</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/analysis.png" alt="有限元前处理与工况" /></td>
    <td width="50%"><img src="docs/images/cad.png" alt="参数化 CAD 与精确 B-rep" /></td>
  </tr>
  <tr>
    <td align="center"><b>网格前处理与工况管理</b></td>
    <td align="center"><b>草图拉伸，内核精确体积 / 表面积</b></td>
  </tr>
</table>

---

## 下载

安装包通过 **GitHub Releases** 分发（单文件约 130 MB，超过 GitHub 仓库 100 MB 限制，
因此不进入 Git 历史）。

**→ [前往 Releases 下载最新版本](https://github.com/huanmengzaowusan/EasyModel3D/releases/latest)**

| 项目       | 说明                                                        |
| ---------- | ----------------------------------------------------------- |
| 安装包     | `EasyModel3D-Setup-<版本号>.exe`（NSIS，x64）               |
| 安装方式   | 免安装绿色版亦可：`release/win-unpacked/EasyModel 3D.exe`   |
| 校验和     | 每个 Release 附 `SHA256SUMS.txt`                            |
| 外部求解器 | Gmsh / CalculiX 为 GPL 程序，**不随安装包分发**，需自行安装 |

安装包未做代码签名，Windows SmartScreen 会提示「未知发布者」，属正常现象。

---

## 快速开始

**环境要求**：Windows 10/11 x64 ｜ Node.js 20+ ｜ npm 10+ ｜ 支持 WebGL 的显卡

```bash
npm install          # 安装依赖
npm run dev         # 开发模式（Vite 开发服务器 + Electron）
npm start           # 构建并启动桌面应用
npm run dist        # 构建 + electron-builder 生成 NSIS 安装包
```

> Windows PowerShell 下若 `npm` 被执行策略拦截，请改用 `npm.cmd`。

**外部求解器（可选）**：未安装 Gmsh / CalculiX 时软件仍可正常启动，
CAE 相关功能会给出明确的安装指引，**不会用假数据顶替**。

- **Gmsh**：加入系统 `PATH`，或在「分析 → 前处理」面板中直接填写 `gmsh.exe` 路径；
- **CalculiX**：软件按 `PATH` 与常见安装目录自动查找 `ccx.exe` / `ccx_static.exe` / `ccx_dynamic.exe`。

### 常用命令

| 命令                              | 作用                                                      |
| --------------------------------- | --------------------------------------------------------- |
| `npm run dev`                     | 开发模式启动（渲染进程热更新 + Electron）                 |
| `npm run build`                   | 生产构建（渲染进程 + 主进程）                             |
| `npm run typecheck`               | 类型检查（三套 tsconfig）                                 |
| `npm run lint` / `npm run format` | ESLint 检查 / Prettier 格式化                             |
| `npm test`                        | 运行 Vitest 测试（单元 + 组件 + 集成）                    |
| `npm run verify`                  | lint + typecheck + format:check + test + build 一体化校验 |
| `npm run test:gmsh`               | 真实 Gmsh 网格解析验证（需 `EM3D_GMSH_MSH`）              |
| `npm run test:solver`             | 真实 CalculiX 悬臂梁验证（需 `EM3D_CCX_PATH`）            |
| `npm run capture:readme`          | 采集 README 界面截图与演示帧                              |
| `npm run generate-licenses`       | 重新生成第三方依赖许可证报告                              |

---

## 技术栈

| 层级     | 技术                       | 说明                                           |
| -------- | -------------------------- | ---------------------------------------------- |
| 桌面外壳 | Electron 45                | Windows 桌面窗口、preload 受控 IPC             |
| UI       | React 19 + TypeScript 5.9  | 菜单栏、工具栏、模型树、视口、属性面板、状态栏 |
| 构建     | Vite 8                     | 渲染进程开发服务器与生产构建                   |
| 三维显示 | Three.js 0.187             | 场景、相机、灯光、网格、坐标轴、轨道控制器     |
| 几何内核 | OpenCascade.js 1.1.1       | 精确 B-rep、布尔运算、STEP 交换（懒加载 wasm） |
| 状态管理 | Zustand 5                  | 界面状态、文档状态与工程状态分离               |
| 图标     | Lucide React               | 统一图标规范                                   |
| 测试     | Vitest 5 + Testing Library | 单元测试与组件测试                             |
| 质量     | ESLint 10 + Prettier 3     | 代码检查与格式化                               |

外部求解器 Gmsh / CalculiX 以独立子进程调用（聚合使用，不捆绑 GPL 二进制）。

---

## 目录结构

```text
EasyModel3D/
├── .github/workflows/       # CI 校验与 Release 发布流水线
├── electron/                # 主进程、preload 与受控 IPC 通道
├── src/
│   ├── components/          # 界面组件
│   ├── core/                # 领域类型、命令注册表、工程格式、材料、草图 / CAD / 仿真数据
│   ├── engines/             # 渲染引擎（Three.js）、显示几何、几何内核适配层
│   ├── modules/             # 应用服务（建模、选择、历史、工程、材料、CAD、仿真）
│   ├── stores/              # Zustand 状态
│   └── styles/              # 设计 token 与全局样式
├── docs/                    # 架构、需求、格式、API、测试、用户与发布文档、决策记录
│   └── images/              # README 与文档使用的界面截图
├── materials/               # 内置材料数据库
├── scripts/                 # 构建、实机验收与文档素材采集脚本
├── tests/                   # 单元、组件与集成测试
└── release/                 # 安装包构建产物（不纳入版本控制）
```

分层约定：`components`（界面）→ `modules`（应用服务）→ `core`（领域与纯计算）→ `engines`（渲染与几何内核）；
文件读写与外部进程能力只经主进程 IPC 调用，渲染进程不直接访问 Node.js。

---

## 文档

| 文档                                             | 内容                               |
| ------------------------------------------------ | ---------------------------------- |
| [用户手册](docs/user-manual.md)                  | 安装、界面操作、建模与完整分析流程 |
| [架构说明](docs/architecture.md)                 | 分层结构与模块边界                 |
| [工程文件格式](docs/data-format.md)              | `.em3d` 容器结构与迁移链           |
| [模块接口约定](docs/api.md)                      | 核心模块的接口与调用约定           |
| [需求与版本范围](docs/requirements.md)           | 功能需求与各阶段完成状态           |
| [测试计划](docs/test-plan.md)                    | 测试分层、用例与验收记录           |
| [打包与发布策略](docs/packaging.md)              | 安装包构建、离线验证与发布检查清单 |
| [第三方依赖许可证](docs/third-party-licenses.md) | 运行时依赖的许可证清单             |
| [AI 协作约定](docs/ai-development-guide.md)      | 面向 AI 编程助手的工作方式约定     |
| [决策记录](docs/decisions/)                      | ADR-0001 ~ ADR-0014 架构决策       |
| [变更日志](CHANGELOG.md)                         | 版本变化记录                       |
| [贡献指南](CONTRIBUTING.md)                      | 提交规范与本地校验流程             |

---

## 路线图

- [x] 基础建模、参数化 CAD、材料与工程属性
- [x] Gmsh 前处理、CalculiX 静力学求解、结果云图与报告导出
- [ ] 几何交换扩展：STL / OBJ 与 IGES 导入导出
- [ ] 物理场扩展：热传导、模态分析、屈曲分析
- [ ] 分析类型扩展：接触与非线性材料
- [ ] 后处理增强：等值线、切片与探针取值

---

## 已知限制

- 几何交换目前只支持 STEP；STL / OBJ 与 IGES 仍在规划中。
- 只实现线性静力学；热传导、模态、屈曲、接触与非线性材料不在当前版本范围。
- 后处理不含等值线、切片与探针取值。
- 安装包未做代码签名，Windows SmartScreen 会提示「未知发布者」。
- 分析结果仅供教学与学习参考。

---

## 贡献

欢迎提交 Issue 与 Pull Request。提交前请先跑通本地校验：

```bash
npm install
npm run verify
```

详见 [贡献指南](CONTRIBUTING.md)。

---

## 许可证

本项目采用 [MIT](LICENSE) 许可证；第三方运行时依赖清单见
[docs/third-party-licenses.md](docs/third-party-licenses.md)。

> ⚠️ **免责声明**：本软件用于教学与学习用途。未经充分验证的计算结果不得作为实际工程设计与安全认证的依据。
