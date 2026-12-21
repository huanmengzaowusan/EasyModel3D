# 贡献指南

感谢参与 EasyModel 3D。本文档说明本地开发、提交与验收约定。

## 1. 环境准备

- Windows 10/11 x64
- Node.js 20 及以上（开发使用 v24.x）、npm 10 及以上
- Git（可选，仅用于版本管理）

```bash
npm install
```

CAE 实机验证另需自行安装 [Gmsh](https://gmsh.info) 与
[CalculiX](http://www.calculix.de)，详见[用户手册](docs/user-manual.md) 1.3 节。

## 2. 提交前必跑校验

```bash
npm run verify
```

该命令依次执行 ESLint、三套 tsconfig 的类型检查、Vitest 测试与生产构建，
全部通过后再提交。集成测试因本机缺少求解器而跳过时，在提交说明中如实标注，
不要把「环境跳过」写成「测试通过」。

需要单独执行时：

| 命令                | 用途                              |
| ------------------- | --------------------------------- |
| `npm run lint`      | ESLint 检查                       |
| `npm run format`    | Prettier 格式化                   |
| `npm run typecheck` | 类型检查（app / electron / node） |
| `npm test`          | Vitest 测试                       |
| `npm run build`     | 生产构建                          |

## 3. 真实求解器与实机验证

| 命令                        | 环境要求                          | 作用                               |
| --------------------------- | --------------------------------- | ---------------------------------- |
| `npm run test:solver`       | `EM3D_CCX_PATH=<ccx.exe 路径>`    | 真实 CalculiX 悬臂梁求解验证       |
| `npm run test:gmsh`         | `EM3D_GMSH_MSH=<output.msh 路径>` | 真实 Gmsh 网格解析验证             |
| `npm run capture:viewport`  | 无                                | 视口实机验证（交互 + 截图 + 报告） |
| `npm run capture:modeling`  | 无                                | 建模实机验证                       |
| `npm run capture:selection` | 无                                | 选择实机验证                       |
| `npm run capture:project`   | 无                                | 工程持久化实机验证                 |
| `npm run capture:history`   | 无                                | 撤销 / 重做实机验证                |
| `npm run capture:materials` | 无                                | 工程属性实机验证                   |
| `npm run capture:cad`       | 无                                | CAD 实机验证                       |

`capture:*` 脚本在 `screenshots/` 下产出截图与 JSON 报告。
调试求解器时可用 `EM3D_DEBUG_KEEP=1` 保留临时工作目录，默认自动清理。

## 4. 代码约定

- 分层不可跨越：`components`（界面）→ `modules`（应用服务）→ `core`（领域与纯计算）→
  `engines`（渲染与几何内核）。业务逻辑不写进 React 组件。
- 文件读写与外部进程能力只经主进程 IPC 调用，渲染进程不直接访问 Node.js。
- 几何内核调用必须经 `GeometryKernelAdapter`；内核未就绪时返回 `NOT_READY`，
  不静默失败、不吞掉异常。
- 所有可触发动作先在 `src/core/commands/registry.ts` 注册，菜单与工具栏只引用命令 ID。
- 颜色、间距、字体、尺寸一律取自 `src/styles/tokens.css`。
- 不得用假数据、静态图片或随机结果冒充真实功能；未实现的功能必须显式禁用或标注。
- 不得为了通过测试而删除测试、弱化断言或隐藏错误。
- 新增行为必须补充测试；工程文件格式改动必须同步迁移链与兼容测试。
- 破坏性操作、依赖大版本升级与目录重构必须先说明影响并获得确认。

## 5. 文档约定

架构、数据格式、接口或命令发生变化时，同步更新对应文档并写入 `CHANGELOG.md`：

- `docs/architecture.md`、`docs/requirements.md`、`docs/data-format.md`、
  `docs/api.md`、`docs/test-plan.md`、`docs/user-manual.md`
- 重要技术决策在 `docs/decisions/` 新增 ADR，编号连续
- 文档中的命令、文件路径与环境变量必须与当前项目一致

## 6. AI 协作

使用 AI 编程助手参与开发时，遵守[AI 协作约定](docs/ai-development-guide.md)
中的通用规则与各阶段专项约定。

## 7. 许可

提交即表示同意你的贡献以本项目的 [MIT](LICENSE) 许可证发布。
