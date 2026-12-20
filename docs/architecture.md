# 架构说明

## 1. 分层

```text
EasyModel 3D
├── 桌面应用层        electron/main.ts、electron/preload.ts、electron/ipc/
├── 用户界面层        src/components/
├── 应用服务层        src/modules/（视口、建模、选择、工程持久化、材料、属性服务）
├── 核心领域层        src/core/（类型、命令注册表、工程文件格式、单位、材料、几何属性、IPC 契约）
├── 计算引擎层        src/engines/renderer/（Three.js 渲染引擎）、src/engines/geometry/
└── 数据层            src/stores/ + 工程文件（.em3d）+ 材料库（materials.json）
```

## 2. 进程与安全边界

- 渲染进程：`contextIsolation: true`、`nodeIntegration: false`，无法访问 Node.js API。
- 主进程与渲染进程之间只通过 preload 暴露的 `window.em3d` 受控 API 通信。
- IPC 通道名集中在 `electron/ipc/channels.ts`，主进程在 `electron/ipc/index.ts` 统一注册。
- 外部链接统一交给系统浏览器，应用窗口禁止新开窗口与页面跳转。
- **文件系统访问全部在主进程**：渲染进程没有 Node.js 权限，读取、保存、
  最近工程列表与自动保存副本都经由受控 IPC，主进程不信任渲染进程入参。

> 说明：`sandbox` 关闭是刻意选择，原因是沙箱化的 preload 无法 require 本地模块，
> 会导致 IPC 通道常量无法复用单一来源。渲染进程本身仍然被隔离，不具备 Node 权限。
> 详见 [ADR-0001](decisions/ADR-0001-进程隔离与-preload-实现.md)。

## 3. 状态管理

| Store              | 职责                                                               | 持久化                         |
| ------------------ | ------------------------------------------------------------------ | ------------------------------ |
| `useUiStore`       | 面板显隐与宽度、当前工具、变换工具模式、主题、状态栏文案、相机坐标 | localStorage（面板布局与主题） |
| `useDocumentStore` | 工程文档、选中对象 ID、对象属性、修改标记、当前工程文件路径        | 否（写入 .em3d 工程文件）      |
| `useProjectStore`  | 最近工程列表、当前工程创建时间、待恢复的自动保存内容               | 否（最近列表由主进程持久化）   |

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
│   ├── types/     领域类型（文档、模型对象、视口类型）
│   ├── modeling/  建模领域逻辑（规格、名义尺寸、创建 / 参数 / 变换命令）
│   ├── units/     单位换算（长度 / 面积 / 体积 / 质量 / 密度，全软件唯一换算入口）
│   ├── materials/ 材料数据结构、校验与材料库读取
│   ├── properties/几何属性解析计算（体积 / 表面积 / 重心 / 质量）
│   ├── project/   工程文件格式（schema、序列化、校验、迁移）
│   ├── commands/  命令注册表
│   └── ipc/       渲染进程访问桌面能力的入口
├── engines/       计算引擎（renderer：Three.js 场景、相机、控制、拾取与资源管理；geometry：显示几何体与网格实测）
├── modules/       应用服务（viewport / modeling / selection / project / materials / properties）
├── stores/        Zustand 状态
├── styles/        设计 token 与全局样式
└── types/         全局类型声明（Electron 桥接契约）
materials/         内置材料数据库（materials.json）
```

## 6. 三维视口分层（阶段 2）

```text
命令注册表 / 视口按钮
        ↓
viewportController（应用服务，只暴露视图语义）
        ↓
ViewportEngine（拥有 Scene / Camera / Renderer / Controls / 渲染循环）
        ↓
Three.js
```

- `src/engines/renderer/ViewportEngine.ts`：引擎主体，负责创建与释放全部三维资源。
- `src/engines/renderer/sceneSetup.ts`：场景、相机、灯光、网格与坐标轴的纯构建函数。
- `src/engines/renderer/fitCamera.ts`：适配模型与重置视角的相机位姿计算（纯函数，可单测）。
- `src/engines/renderer/dispose.ts`：遍历释放几何体、材质与贴图。
- `src/engines/renderer/theme.ts`：视口配色，跟随界面明暗主题切换。
- `src/engines/renderer/modelLayer.ts`：模型图层，把文档对象映射为显示网格并负责回收。
- `src/engines/renderer/viewportRegistry.ts`：登记当前活动引擎，供应用服务调用。
- `src/modules/viewport/viewportController.ts`：界面与命令层唯一的视口入口。

React 组件 `src/components/Viewport/Viewport.tsx` 只负责挂载引擎、渲染 HUD 与错误提示，
不直接操作 `scene`。详细决策见 [ADR-0004](decisions/ADR-0004-视口渲染引擎与React生命周期边界.md)。

## 7. 设计规范

- 所有颜色、间距、字体、尺寸、层级定义在 `src/styles/tokens.css`，组件不得硬编码色值。
- 深色主题为默认值，浅色主题通过 `[data-theme="light"]` 覆盖同名 token。
- 三维视口配色集中在 `src/engines/renderer/theme.ts`，与界面 token 保持同一套色板。
- 图标统一使用 Lucide React，尺寸 12 / 14 / 16 px 三档。

## 8. 建模分层（阶段 3）

```text
工具栏 / 菜单
        ↓
modelingService（应用服务：校验、写入文档、选中对象）
        ↓
createPrimitiveCommand（领域命令，纯函数：唯一 ID、自动命名）
        ↓
useDocumentStore.document.objects  ← 唯一数据源
        ↓
模型树 / 属性面板            视口组件
                                ↓
                    ViewportEngine.syncModel() → ModelLayer
```

- 界面层只调用 `ModelingService`，不得直接操作 Three.js 场景。
- 视口不保存业务状态：`ModelLayer` 按对象 ID 增量同步显示网格，
  参数变化才重建几何体，对象从文档删除时同步回收网格与几何体。
- 领域逻辑（`core/modeling`）为纯函数，不依赖 React、Zustand 与 Three.js，可独立单测。

详细决策见 [ADR-0005](decisions/ADR-0005-基础几何体建模与视口同步机制.md)。

## 10. 选择与变换分层（阶段 4）

```text
三维视口指针事件
        ↓
ViewportEngine（射线拾取 / TransformControls，引擎层）
        ↓  onPick / onTransformChange 回调
selectionService（应用服务：选择、改参数、改变换、删除）
        ↓
updateParametersCommand / updateTransformCommand（领域命令，纯函数）
        ↓
useDocumentStore.document.objects  ← 唯一数据源
        ↓
模型树 / 属性面板            视口组件
                                ↓
                    ViewportEngine.syncModel() → ModelLayer
```

- 引擎只翻译用户操作为语义，不直接写文档；文档写入一律经 `selectionService`。
- 选中 / 悬停高亮只改材质配色，不改变任何几何数据。
- 变换手柄拖动通过 `onTransformChange` 回调回写文档，
  文档变化再经 `syncModel` 同步回显示网格，单向闭合无回环。
- 属性面板的数值输入先在本地编辑，失焦或回车时提交，非法值被拒绝并回退。

详细决策见 [ADR-0006](decisions/ADR-0006-选择拾取与变换编辑机制.md)。

## 11. 工程持久化分层（阶段 5）

```text
菜单 / 工具栏 / 快捷键 / 关闭确认
        ↓
projectService（应用服务：新建、保存、另存为、打开、自动保存、恢复、未保存确认）
        ↓
core/project（纯领域模块：序列化 → 迁移 → 校验）
        ↓
preload 受控 API（window.em3d.project）
        ↓
主进程 projectFile.ts（原子写入、文件对话框、最近列表、自动保存槽位）
        ↓
磁盘（.em3d / userData）
```

- `src/core/project/` 为纯函数模块，不依赖 Electron、React 与状态层：
  - `schema.ts`：文件结构与版本常量；
  - `serializer.ts`：文档 → 文件文本、文件文本 → JSON；
  - `migrations.ts`：版本迁移链；
  - `validator.ts`：结构与数值合法性校验；
  - `index.ts`：`loadProjectFile` 串起「解析 → 迁移 → 校验」。
- `src/modules/project/projectService.ts` 是界面层唯一的工程文件入口：
  界面不直接调用 IPC，也不直接操作文档结构。
- `electron/ipc/projectFile.ts` 负责一切磁盘操作，写入采用临时文件 + 原子替换。
- `useDocumentStore.loadDocument` 是「用磁盘内容整体替换当前工程」的唯一入口，
  替换时必须清空选中状态，避免属性面板残留旧对象引用。
- 关闭确认：主进程 `close` 事件先 `preventDefault`，
  由渲染进程询问用户，确认后才通过 `app:confirm-close` 真正关闭。

详细决策见 [ADR-0007](decisions/ADR-0007-工程文件持久化与原子写入.md)。

## 12. 编辑历史分层（阶段 6）

```text
工具栏 / 菜单 / 快捷键 / 属性面板 / 模型树 / 视口变换手柄
        ↓
modelingService / selectionService（应用服务）
        ↓  historyService.execute(command)
CommandHistory（撤销栈 + 重做栈，线性，容量上限 100）
        ↓  command.execute() / command.undo()
CommandContext（对象列表 / 选中状态 / 未保存标记）
        ↓
useDocumentStore.document.objects  ← 唯一数据源
```

- `src/core/history/` 为纯领域模块：命令接口、历史栈与七类具体命令，
  不依赖 React、Zustand 与 Three.js，可独立单测。
- 界面层不得直接构造命令：所有文档修改经建模 / 选择服务登记到历史栈，
  由历史栈统一负责执行、撤销与重做。
- 命令只按对象 ID 精确回写文档，不整体替换工程元信息；
  文档状态新增 `replaceObjects` 作为命令系统的唯一写入入口。
- 合并策略：一次拖拽（mouseDown → mouseUp）内的连续变换合并为一步，
  属性面板的每次提交独立成步。
- 历史不写入工程文件：新建 / 打开工程时清空历史，保存工程时保留历史。

详细决策见 [ADR-0008](decisions/ADR-0008-撤销重做与命令系统.md)。

## 13. 材料与工程属性分层（阶段 7）

```text
属性面板 / 材料库对话框 / 「分析 → 材料」菜单
        ↓
materialService（应用服务：材料查询、分配、清除）
        ↓  historyService.execute(SetMaterialCommand)
useDocumentStore.document.objects[].materialId  ← 唯一数据源
        ↓
propertiesService（应用服务：对象与工程属性汇总）
        ↓
core/properties（解析计算，纯函数）
core/units（单位换算，纯函数）
core/materials（材料数据与校验，纯函数）
engines/geometry/meshMeasurement（网格实测，Three.js 适配层）
```

- `src/core/units/` 是全软件唯一的换算入口：
  长度基准 mm、面积基准 mm²、体积基准 mm³、质量基准 kg、密度基准 g/cm³。
- `src/core/materials/` 定义材料结构、校验规则与材料库读取：
  密度必须为正且在合理区间，来源与适用范围不得为空，材料 ID 必须唯一。
- `src/core/properties/` 用参数化定义解析计算体积、表面积与重心，
  不依赖 Three.js，可独立单测。
- `src/engines/geometry/meshMeasurement.ts` 用散度定理测量显示网格的
  体积与表面积，用于量化三角网格离散误差。
- **解析结果与网格实测结果必须分别标注**，界面不得把三角网格结果
  称为精确 B-rep 结果；非均匀缩放时表面积无闭式解，明确显示「不可用」。
- 材料分配经 `SetMaterialCommand` 进入撤销历史，可撤销、可重做。
- 保存工程时把实际用到的材料写入 `document.materials` 快照，
  保证工程自包含、结果可复现；材料解析优先级为「工程快照 > 内置材料库」。

详细决策见 [ADR-0009](decisions/ADR-0009-材料库与工程属性计算.md)。

## 14. 后续阶段规划

- 阶段 8：所有几何内核调用经 `GeometryKernelAdapter`，UI 组件不得直连内核 API；
  届时用精确 B-rep 结果替换阶段 7 的解析计算。
- 阶段 9 ~ 11：CAE 前处理、求解与后处理，直接复用阶段 7 的材料物性。
- 阶段 12：工程格式随几何 / 网格 / 求解数据扩展，届时新增 manifest 段与迁移规则。
