# 变更日志

本文件记录 EasyModel 3D 的显著变更，格式参考 Keep a Changelog。

## [0.4.0] — 阶段 4：选择、变换和属性编辑

### 新增

- 领域层 `src/core/modeling`：
  - `updateParametersCommand.ts`：基础几何体参数更新命令（纯函数），合并后整体校验。
  - `updateTransformCommand.ts`：变换更新命令与 `clampTransform` 夹取函数。
- 核心类型 `src/core/types/viewport.ts`：变换工具模式 `TransformMode`。
- 应用服务 `src/modules/selection/selectionService.ts`：选择、清除、改参数、改变换、
  重命名与删除的统一入口，非法输入返回明确错误且不写入文档。
- 拾取计算 `src/engines/renderer/picking.ts`：屏幕坐标换算与射线拾取纯函数。
- 引擎能力：`ViewportEngine` 接入 TransformControls（移动 / 旋转 / 缩放手柄）、
  左键点击拾取、悬停高亮与选中绑定；`ModelLayer` 增加选中 / 悬停高亮与可见网格拾取集。
- 界面：视口右上角新增「移动 / 旋转 / 缩放」变换工具按钮；
  属性面板支持编辑名称、尺寸、位置、旋转与缩放，并提供「删除对象」按钮；
  模型树选中节点与属性面板保持同步。
- 命令：`edit.delete`（Delete）、`edit.duplicate`、`edit.clearSelection`（Escape）转为已实现；
  工具栏新增「复制」「删除」按钮。
- 脚本 `scripts/verify-selection.cjs`：Electron 离屏实机验证脚本，
  真实拾取模型、修改属性并删除对象，输出截图与报告。
- 文档：新增 ADR-0006（选择拾取与变换编辑机制），更新架构、需求、API 与测试计划。

### 变更

- `useDocumentStore` 新增 `updateObjectParameters`、`updateObjectTransform`、`setObjectName`、
  `removeObject`；`selectObject` 对不存在的 ID 按清除处理，删除对象时同步清理选中状态。
- `useUiStore` 新增 `transformMode`，重置布局时一并复位。
- 视口交互提示更新为「左键点击选择 · 拖动旋转 · 中键/右键平移 · 滚轮缩放」。
- 菜单栏按 Esc 关闭菜单时阻止默认行为，避免与「清除选择」快捷键同时触发。

### 修复

- 拾取与相机旋转抢占左键：位移不超过 5 px 视为点击选择，超过阈值视为拖动旋转，两者共存。
- 变换手柄可能拖出 0 缩放：手柄回写前先夹取到合法区间，属性面板手工输入则拒绝并提示。
- 删除对象后属性面板仍引用旧对象：删除与选择清理合并为同一次状态更新。
- 属性面板改为可编辑输入后，既有测试断言同步更新为 `toHaveValue`，断言强度不变。

### 测试

- 新增 6 个测试文件、35 个用例（参数更新命令、变换更新命令、拾取、选择服务、
  视口选择与变换、选择编辑组件流程），并更新模型图层与建模流程的既有用例。
- 全量：27 个测试文件、137 个用例全部通过；lint、typecheck、format:check、build 全部通过。
- 实机验证：点击空白清除选择、点击模型重新拾取、宽度 100 → 300 后适配距离由 189.1 mm
  变为 499.1 mm（几何真实变化）、删除后绘制调用降为 2 次，`consoleErrors` 为空。

### 已知限制

- 撤销 / 重做尚未实现（阶段 6），本阶段的编辑与删除暂时无法回退。
- 变换手柄拖动期间每帧回写文档，会触发一次视口组件重渲染；对象规模增大后需要节流。
- 负缩放（镜像）、阵列与顶点级编辑仍未开放（阶段 7、阶段 8）。
- 本阶段仍是 Three.js 三角网格近似，不是精确 B-rep 几何内核。
- 离屏验证脚本为人工验收工具，依赖 Chromium 软件渲染，不代表真实显卡下的帧率表现。

## [0.3.0] — 阶段 3：基础几何体创建

### 新增

- 领域层 `src/core/modeling`：
  - `primitiveSpecs.ts`：四种基础几何体的默认值、取值范围、显示名称与参数校验。
  - `primitiveExtents.ts`：名义半尺寸计算与新对象的自动排布位置。
  - `createPrimitiveCommand.ts`：几何体创建命令（纯函数），负责唯一 ID、自动命名与参数校验。
- 应用服务 `src/modules/modeling/modelingService.ts`：界面层创建模型对象的唯一入口，
  写入工程文档、选中新对象并返回结构化结果。
- 计算引擎层 `src/engines/geometry/primitiveGeometry.ts`：按类型与参数构建 Three.js 几何体。
- 显示图层 `src/engines/renderer/modelLayer.ts`：文档对象到显示网格的增量同步，
  按 ID 复用网格，参数变化时重建几何体，显隐跟随文档。
- 界面：工具栏新增「长方体 / 球体 / 圆柱体 / 圆锥体」按钮组；
  模型树显示真实对象并提供逐个显隐开关；属性面板显示类型、几何参数与变换信息。
- 脚本 `scripts/verify-modeling.cjs`：Electron 离屏实机验证脚本，
  真实点击工具栏创建四种几何体，读取模型树、属性面板与视口 HUD 数据并输出截图与报告。
- 文档：新增 ADR-0005（基础几何体建模与视口同步机制），更新架构、需求、API 与测试计划。

### 变更

- 核心类型 `ModelObject` 拆分为 `PrimitiveModelObject` 与 `GenericModelObject` 判别联合，
  基础几何体参数按类型细分，不再依赖无约束的 `Record`。
- 移除阶段 2 的测试立方体，场景内容完全来自工程文档。
- `useDocumentStore` 新增 `addObject`、`setObjectVisibility`、`toggleObjectVisibility`；
  `addObject` 在 ID 重复时抛出错误，不写入文档。
- 「重置视角」在有模型内容时使用标准观察方向并自动框住内容，
  避免模型创建在原点之外后重置视角看不到任何东西。

### 修复

- 创建多个对象时全部堆叠在原点导致无法区分：新对象按已有对象占位沿 +X 依次排开，
  并落在网格平面上。
- 阶段 2 的测试立方体与阶段 3 的真实模型同时出现在场景中造成混淆。

### 测试

- 新增 5 个测试文件、25 个用例（几何体规格、名义尺寸、创建命令、建模服务、模型图层、
  以及工具栏到模型树的端到端创建流程）。
- 全量：21 个测试文件、94 个用例全部通过；lint、typecheck、build 全部通过。
- 实机验证：4 种几何体创建成功，模型树与属性面板同步，绘制调用由 2 增至 6、
  三角面 3276，隐藏对象后绘制调用降为 5，`consoleErrors` 为空。

### 已知限制

- 本阶段使用 Three.js 三角网格近似表达基础几何体，不是精确 B-rep 几何内核；
  体积、表面积与质量等精确计算需等到阶段 8。
- 新建对象使用规格默认尺寸，界面尚未开放自定义尺寸输入（属性编辑在阶段 4）。
- 模型树选择已可用，但视口内尚未支持拾取选择与直接变换（阶段 4）。
- 离屏验证脚本为人工验收工具，依赖 Chromium 软件渲染，不代表真实显卡下的帧率表现。

## [0.2.0] — 阶段 2：Three.js 三维视口

### 新增

- 计算引擎层 `src/engines/renderer`：Three.js 场景、PerspectiveCamera、WebGLRenderer、
  环境光与方向光、网格辅助线、XYZ 坐标轴、OrbitControls 与测试立方体。
- `ViewportEngine`：统一管理渲染循环、容器尺寸自适应与全部 GPU 资源释放；
  渲染表面通过 `RendererSurface` 接口抽象，单元测试可注入替身。
- 应用服务 `src/modules/viewport/viewportController.ts`：界面与命令层操作视口的唯一入口。
- 视图类命令：重置视角（Home）、适配模型、显示/隐藏网格、显示/隐藏坐标轴。
- 视口 HUD：实时显示帧率、绘制调用、三角面数量、相机坐标与相机到目标距离。
- 状态栏「坐标」字段显示真实相机坐标（未启动视口时显示占位符）。
- 状态提示新增 `success` 色调，成功与失败反馈用不同颜色区分。
- `scripts/verify-viewport.cjs`：Electron 离屏实机验证脚本，驱动真实指针与滚轮事件，
  读取 HUD 数据、收集控制台错误并输出截图与 JSON 报告。
- 依赖：three 0.187.0、@types/three 0.187.0。
- 测试：新增 5 个测试文件、28 个用例（引擎、相机计算、控制器、视口组件）。
- 文档：新增 ADR-0004（视口渲染引擎与 React 生命周期边界），更新架构、需求、API 与测试计划。

### 修复

- 坐标轴与网格中心线处于同一深度平面导致的闪烁：坐标轴抬升 0.2 mm。
- 浅色主题下测试模型偏暗：调整浅色主题模型配色。
- 浅色主题下三维场景未同步换肤：视口配色随界面主题切换。
- 测试输出噪声：jsdom 环境固定画布上下文为 null，并过滤 Three.js 的预期错误日志。

### 已知限制

- 视口中的立方体是阶段 2 的测试对象，阶段 3 起由真实模型对象替代。
- 左键当前用于旋转视图，阶段 4 起将切换为对象拾取选择。
- 离屏验证脚本为人工验收工具，依赖 Chromium 软件渲染，不代表真实显卡下的帧率表现。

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
