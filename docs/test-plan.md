# 测试计划

## 1. 测试分层

| 层级       | 工具                     | 检查内容                                           |
| ---------- | ------------------------ | -------------------------------------------------- |
| 单元测试   | Vitest                   | 参数计算、单位换算、序列化、命令注册表、状态存储   |
| 组件测试   | Vitest + Testing Library | 菜单栏、工具栏、模型树、属性面板、状态栏、整体布局 |
| 集成测试   | Vitest + Testing Library | 菜单命令与布局状态联动                             |
| 引擎测试   | Vitest                   | 场景构建、相机适配、引擎生命周期与资源释放         |
| 实机验证   | Electron 离屏脚本        | 真实 WebGL 渲染、鼠标交互、窗口缩放、截图取证      |
| 端到端测试 | Playwright（规划中）     | 新建、建模、保存、重新打开                         |
| 几何测试   | 规划中（阶段 8）         | 布尔运算、体积和边界                               |
| 求解验证   | 规划中（阶段 10）        | 解析解对比、网格收敛                               |

## 2. 阶段 1 测试用例与结果

执行命令：`npm run test`（Vitest 5，jsdom 环境）

| 文件                                        | 用例 | 覆盖内容                                                                             | 结果 |
| ------------------------------------------- | ---- | ------------------------------------------------------------------------------------ | ---- |
| `tests/unit/commands.test.ts`               | 5    | 命令 id 一致性、未注册命令报错、菜单与工具栏命令均已登记、实现状态判定、计划阶段标注 | 通过 |
| `tests/unit/uiStore.test.ts`                | 4    | 面板显隐切换、宽度上下限、重置布局、主题切换                                         | 通过 |
| `tests/unit/document.test.ts`               | 3    | 空工程结构、ID 唯一性、模型树分组                                                    | 通过 |
| `tests/components/AppLayout.test.tsx`       | 3    | 六大区域渲染、菜单隐藏面板、帮助对话框开关                                           | 通过 |
| `tests/components/MenuBar.test.tsx`         | 3    | 一级菜单渲染、未实现命令禁用与标注、已实现命令触发                                   | 通过 |
| `tests/components/ModelTree.test.tsx`       | 2    | 工程根节点与分类节点、无对象时明确空状态                                             | 通过 |
| `tests/components/PropertiesPanel.test.tsx` | 2    | 工程信息展示、未选中时的空状态                                                       | 通过 |
| `tests/components/StatusBar.test.tsx`       | 3    | 状态与单位、坐标占位符、视口回填的真实相机坐标                                       | 通过 |
| `tests/unit/shortcuts.test.ts`              | 5    | 快捷键规范化、命令查找、额外修饰键不误触发                                           | 通过 |
| `tests/components/Shortcuts.test.tsx`       | 3    | 未实现命令给出提示、已实现命令直接执行、对话框期间忽略快捷键                         | 通过 |

## 3. 阶段 2 测试用例与结果

执行命令：`npm run test`（Vitest 5，jsdom 环境）

| 文件                                    | 用例 | 覆盖内容                                                                                                                                      | 结果 |
| --------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `tests/unit/rendererScene.test.ts`      | 6    | 场景背景色、相机视场角与位置、灯光构成、网格顶点数与覆盖范围、坐标轴长度、测试立方体材质                                                      | 通过 |
| `tests/unit/fitCamera.test.ts`          | 5    | 相机沿给定方向偏离包围盒中心、余量系数缩放、窄视口需要更远距离、空包围盒不产生非法距离、零向量回退                                            | 通过 |
| `tests/unit/viewportEngine.test.ts`     | 9    | 场景对象齐备、画布挂载与移除、重复释放安全、resize 同步宽高比、释放后停止渲染循环、渲染器失败回退、主题切换、网格与坐标轴开关、重置与适配视角 | 通过 |
| `tests/unit/viewportController.test.ts` | 1    | 视口未挂载时所有视图操作安全失败                                                                                                              | 通过 |
| `tests/components/Viewport.test.tsx`    | 5    | 画布挂载到视口容器、重置与适配的状态反馈、网格与坐标轴按钮状态、卸载释放渲染器、WebGL 不可用的错误提示                                        | 通过 |

合计：**15 个测试文件、59 个用例全部通过**（阶段 1 的 31 个用例保持通过）。

### 测试环境约定

- jsdom 不提供 WebGL：`tests/setup.ts` 将 `HTMLCanvasElement.prototype.getContext` 固定返回 `null`，
  并过滤 Three.js 在该情况下固定输出的一行错误日志，保证测试输出干净可读。
- 渲染器通过 `ViewportEngine` 的 `createRenderer` 选项注入替身（`tests/helpers/fakeRenderer.ts`），
  因此渲染循环、resize 与资源释放逻辑无需真实显卡即可验证。

## 4. 静态检查与构建

| 检查       | 命令                   | 结果                                        |
| ---------- | ---------------------- | ------------------------------------------- |
| 类型检查   | `npm run typecheck`    | 通过（app / electron / node 三套 tsconfig） |
| 代码检查   | `npm run lint`         | 通过（0 error / 0 warning）                 |
| 格式化检查 | `npm run format:check` | 通过                                        |
| 生产构建   | `npm run build`        | 通过（渲染进程 + 主进程）                   |

## 5. 人工验收（阶段 1）

- [x] Electron 窗口可实际启动，六个区域渲染正常（见 `screenshots/phase1-ui.png`）。
- [x] 状态栏显示真实运行时版本（v0.1.0 · Electron 45.8.2），说明 preload 与 IPC 通路可用。
- [x] 按下 Ctrl+S（尚未实现的命令）时，状态栏显示「「保存工程」预计 阶段 5 实现，当前不可用」。
- [x] 未实现的命令在菜单与工具栏中均被禁用并标注「未实现」。
- [x] 模型树与属性面板在无数据时显示明确空状态，没有假数据。

## 6. 实机验收（阶段 2）

执行命令：`npm run capture:viewport`（构建后启动 Electron 离屏窗口，驱动真实指针与滚轮事件，
读取视口 HUD 的真实数据并保存截图；报告写入 `screenshots/phase2-report.json`）

- [x] 画布在 10 秒内挂载，WebGL 上下文为 `WebGL 2.0 (OpenGL ES 3.0 Chromium)`。
- [x] 真实渲染数据：绘制 3 次、三角面 12、帧率 60 FPS（网格 + 坐标轴 + 测试立方体）。
- [x] 左键拖动旋转：相机由 `180.0, 140.0, 220.0` 变为 `-69.0, 279.2, 132.9`。
- [x] 滚轮缩放：相机距离由 316.9 mm 变为 258.1 mm。
- [x] 适配模型：相机距离变为 169.7 mm，目标点对准模型中心。
- [x] 关闭网格与坐标轴后绘制调用由 3 次降为 1 次，说明开关真实生效。
- [x] 重置视角：相机恢复 `180.0, 140.0, 220.0`，与默认值一致。
- [x] 窗口从 1440×900 缩放到 1100×720 时，画布缓冲由 884×797 变为 543×615，比例同步。
- [x] 切换浅色主题后三维场景背景与网格同步换肤。
- [x] 全程 `consoleErrors` 为空，无持续报错。
- [x] 截图：`phase2-viewport.png`、`phase2-rotate.png`、`phase2-zoom.png`、`phase2-fit.png`、
      `phase2-hide-grid-axes.png`、`phase2-reset.png`、`phase2-resize.png`、`phase2-light-theme.png`。

## 7. 阶段 3 计划补充的用例

- 创建几何体后 ProjectDocument、模型树与视口三者状态一致。
- 对象 ID 唯一且稳定，非法参数不产生无效模型。
- 视口对象与文档对象的增删改同步。
