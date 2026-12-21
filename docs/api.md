# 模块接口约定

## 1. 命令注册表

文件：`src/core/commands/registry.ts`

```ts
interface CommandDefinition {
  id: string;
  label: string;
  shortcut?: string;
  status: 'implemented' | 'planned';
  phase: string;
  description: string;
}
```

- `getCommand(id)`：查询命令定义，未注册时抛出明确错误。
- `isCommandEnabled(id)`：仅 `implemented` 返回 true。
- `listCommands()`：返回全部命令，用于帮助对话框与测试校验。

新增命令的步骤：

1. 在注册表登记命令与状态。
2. 在菜单配置（`src/components/MenuBar/menuConfig.ts`）或工具栏配置中引用。
3. `implemented` 的命令在 `src/main/App.tsx` 的 `runCommand` 中分发；
   `planned` 的命令无需实现，界面会自动禁用并标注计划阶段。

阶段 2 新增的视图类命令：`view.resetCamera`（Home）、`view.fitModel`、
`view.toggleGrid`、`view.toggleAxes`。

阶段 3 新增的建模类命令：`model.box`、`model.sphere`、`model.cylinder`、`model.cone`，
均在 `App.tsx` 中分发到 `modelingService`。

阶段 4 新增的编辑类命令：`edit.delete`（Delete）、`edit.duplicate`、
`edit.clearSelection`（Escape），在 `App.tsx` 中分别分发到 `selectionService`
与 `modelingService.duplicate`。

阶段 7 起 `analysis.material`（材料库）由「未实现」转为「已实现」，
在 `App.tsx` 中分发到 `openDialog('materials')`，打开材料库对话框。

阶段 8 新增的 CAD 类命令：`model.sketch`、`model.editSketch`、`model.extrude`、
`model.revolve`、`model.booleanUnion`、`model.cut`、`model.booleanIntersection`、
`file.importStep`、`file.exportStep`，在 `App.tsx` 中分发到 `cadService`
与 `uiStore`（打开草图编辑器 / 特征对话框）。
阶段 9 起 `analysis.mesh`（前处理）已启用，在 `App.tsx` 中分发到
`openDialog('analysis')`，打开分析前处理面板。
阶段 11 起 `analysis.solve`（求解）与 `analysis.results`（结果查看）已启用：
`analysis.solve` 经 `resultService.solveAndStore` 真实调用 CalculiX，
成功后自动打开结果面板；`analysis.results` 打开 `ResultsDialog`（详见第 24 节）。

## 2. 状态存储

### useUiStore

| 字段                                | 说明                                                    |
| ----------------------------------- | ------------------------------------------------------- |
| `treeVisible` / `propertiesVisible` | 左右面板是否显示                                        |
| `treeWidth` / `propertiesWidth`     | 面板宽度，限制在 200 - 520 px                           |
| `activeTool`                        | 当前工具：`select` / `sketch` / `extrude` / `cut`       |
| `transformMode`                     | 变换工具模式：`off` / `translate` / `rotate` / `scale`  |
| `theme`                             | `dark` / `light`                                        |
| `statusMessage`                     | 状态栏文案                                              |
| `statusTone`                        | `idle` / `warning` / `success`                          |
| `cameraPosition`                    | 视口回填的相机坐标，未启动视口时为 `null`               |
| `sketchEditorObjectId`              | 草图编辑器当前编辑的对象 ID，未打开时为 `null`          |
| `featureRequest`                    | 特征对话框请求（`{ sketchId, type }`），未打开时为 null |

方法：`toggleTree`、`toggleProperties`、`resetLayout`、`setTreeWidth`、`setPropertiesWidth`、
`setActiveTool`、`setTransformMode`、`setTheme`、`toggleTheme`、`setStatusMessage`、
`setCameraPosition`、`openDialog`、`closeDialog`、`openFeatureDialog`、
`openSketchEditor`、`closeSketchEditor`。

### useDocumentStore

| 字段               | 说明                              |
| ------------------ | --------------------------------- |
| `document`         | 当前工程文档（`ProjectDocument`） |
| `selectedObjectId` | 当前选中对象 ID，可为空           |
| `dirty`            | 是否有未保存修改                  |

方法：

| 方法                                 | 说明                                            |
| ------------------------------------ | ----------------------------------------------- |
| `selectObject(id)`                   | 设置当前选中对象 ID；传入不存在的 ID 按清除处理 |
| `setProjectName(name)`               | 修改工程名称                                    |
| `addObject(object)`                  | 追加模型对象；ID 重复时抛出错误，不写入文档     |
| `setObjectVisibility(id, visible)`   | 设置对象显隐；对象不存在时不做修改              |
| `toggleObjectVisibility(id)`         | 切换对象显隐                                    |
| `updateObjectParameters(id, params)` | 更新基础几何体尺寸参数；对象不存在时返回 false  |
| `updateObjectTransform(id, tf)`      | 更新对象变换；对象不存在时返回 false            |
| `setObjectName(id, name)`            | 修改对象名称；名称为空时返回 false              |
| `removeObject(id)`                   | 删除对象；若删除的是选中对象则同时清理选择      |
| `resetDocument(name)`                | 重置为空工程                                    |

## 3. 领域类型

文件：`src/core/types/document.ts`

- `ProjectDocument`：工程文档（`schemaVersion` 当前为 `1.1`）。
- `ModelObject`：模型对象判别联合：
  - `PrimitiveModelObject`（`kind: 'primitive'`）带 `primitiveType` 与按类型细分的
    `parameters`（`BoxParameters` / `SphereParameters` / `CylinderParameters` / `ConeParameters`）；
  - `SketchModelObject`（`kind: 'sketch'`）带 `sketch: SketchData`
    （二维实体与约束，见 `core/sketch`）；
  - `FeatureModelObject`（`kind: 'feature'`）带 `feature: FeatureDefinition`
    （extrude/revolve + sketchId + 可选旋转轴）与参数（拉伸距离 mm / 旋转角度°）；
  - `SolidModelObject`（`kind: 'solid'`）带 `solid: SolidSource`
    （boolean 并/差/交来源对象，或 imported STEP 文本 + `solidIndex`）；
  - `MeshModelObject`（`kind: 'mesh'`）为阶段 9 有限元网格预留。
- `Transform3D`：位置（mm）、旋转（度）、缩放。
- `isPrimitiveObject` / `isSketchObject` / `isFeatureObject` / `isSolidObject`：类型守卫。
- `createTransform(position?, rotation?, scale?)`：生成变换，默认单位阵。
- `createId(prefix)`：生成带前缀的唯一 ID。
- `createEmptyProject(name)`：创建空工程。
- `groupObjectsByKind(objects)`：按模型树分类归组。

## 3.1 建模领域模块（阶段 3）

文件：`src/core/modeling/`

```ts
// primitiveSpecs.ts
getPrimitiveSpec(type): PrimitiveSpec;
validatePrimitiveParameters(type, input?):
  | { ok: true; parameters: PrimitiveParameters }
  | { ok: false; errors: string[] };
listPrimitiveParameters(type, parameters): PrimitiveParameterEntry[];

// primitiveExtents.ts
computePrimitiveExtents(type, parameters): { half: Vec3 };
computeCascadePosition(existingObjects, type, parameters): Vec3;

// createPrimitiveCommand.ts
createPrimitiveCommand(input, context): CreatePrimitiveResult;
buildPrimitiveName(type, existingObjects): string;

// updateParametersCommand.ts（阶段 4）
updatePrimitiveParametersCommand(object, input): UpdateParametersResult;

// updateTransformCommand.ts（阶段 4）
updateObjectTransformCommand(object, update): UpdateTransformResult;
clampTransform(update): TransformUpdate;
```

- 参数必须为有限数字且落在规格声明的范围内，否则返回错误且不产出对象。
- 创建命令保证 ID 唯一；显式 ID 与已有对象重复时直接失败。
- 参数更新命令只覆盖传入的键，合并后按规格整体重新校验，返回新对象而不修改原对象。
- 变换更新命令校验位置（±1e7 mm）、旋转（±1e5 度）与缩放（绝对值 0.01 ~ 1000），
  缩放为 0 时拒绝；`clampTransform` 把任意输入夹取到合法区间，供变换手柄使用。

## 3.2 建模应用服务（阶段 3）

文件：`src/modules/modeling/modelingService.ts`

```ts
interface ModelingResult {
  ok: boolean;
  object: PrimitiveModelObject | null;
  errors: string[];
}

modelingService.createPrimitive(type, overrides?): ModelingResult;
modelingService.createBox(): ModelingResult;
modelingService.createSphere(): ModelingResult;
modelingService.createCylinder(): ModelingResult;
modelingService.createCone(): ModelingResult;
```

- 界面层创建模型对象的唯一入口：校验参数 → 写入工程文档 → 选中新对象。
- 失败时不写入文档，不会产生无效模型。
- `overrides` 支持 `parameters`、`id`、`name`、`position`、`rotation`、`scale`。

## 3.3 选择与编辑应用服务（阶段 4）

文件：`src/modules/selection/selectionService.ts`

```ts
interface EditingResult {
  ok: boolean;
  errors: string[];
  message?: string;
}

selectionService.getSelected(): ModelObject | null;
selectionService.select(id: string | null): EditingResult;
selectionService.clear(): EditingResult;
selectionService.updateParameters(input: Record<string, unknown>): EditingResult;
selectionService.updateTransform(update: TransformUpdate, targetId?: string): EditingResult;
selectionService.updateTransformFromTool(update: TransformUpdate, targetId?: string): EditingResult;
selectionService.rename(name: string): EditingResult;
selectionService.deleteSelected(): EditingResult;
```

- 界面层修改选中状态与对象属性的唯一入口；非法输入一律返回明确错误，不写入文档。
- `updateTransformFromTool` 先夹取再校验，用于变换手柄回写；
  `updateTransform` 为严格校验，用于属性面板手工输入。
- `deleteSelected` 删除对象的同时清理选中状态，避免属性面板残留旧引用。

## 4. 视口应用服务

文件：`src/modules/viewport/viewportController.ts`

界面层与命令层操作三维视口的唯一入口，不直接接触渲染引擎。

```ts
interface ViewportToggleResult {
  ok: boolean;      // 视口是否可用
  visible: boolean; // 操作后的显隐状态
}

viewportController.isReady(): boolean;
viewportController.resetView(): boolean;        // 重置为默认视角
viewportController.fitModel(): boolean;         // 适配模型内容
viewportController.toggleGrid(): ViewportToggleResult;
viewportController.toggleAxes(): ViewportToggleResult;
viewportController.setTransformMode(mode: TransformMode): boolean;
viewportController.getTransformMode(): TransformMode;
```

视口未挂载或 WebGL 不可用时，所有方法安全返回失败值，由调用方给出明确提示。

## 5. 渲染引擎接口

文件：`src/engines/renderer/ViewportEngine.ts`

```ts
class ViewportEngine {
  constructor(options: ViewportEngineOptions);

  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly contentRoot: THREE.Group; // 模型内容根节点，承载真实模型对象
  readonly error: Error | null; // 初始化失败原因
  readonly ready: boolean;

  getCameraInfo(): CameraInfo;
  syncModel(objects: ModelObject[]): void; // 按文档对象列表同步显示网格
  get modelCount(): number;
  resetView(): void; // 有内容时用标准方向框住内容，无内容时回到默认机位
  fitToContent(): void;
  setGridVisible(visible: boolean): void;
  isGridVisible(): boolean;
  toggleGrid(): boolean;
  setAxesVisible(visible: boolean): void;
  isAxesVisible(): boolean;
  toggleAxes(): boolean;
  setSelectedObject(objectId: string | null): void; // 选中高亮 + 挂载变换手柄
  getSelectedObject(): string | null;
  setHoveredObject(objectId: string | null): void; // 悬停高亮
  setTransformMode(mode: TransformMode): void; // off / translate / rotate / scale
  getTransformMode(): TransformMode;
  setTheme(theme: ViewportThemeName): void;
  dispose(): void; // 释放渲染循环、监听器、控制器、几何体、材质与渲染器
}
```

构造选项：

| 选项                | 说明                                                       |
| ------------------- | ---------------------------------------------------------- |
| `container`         | 承载画布的容器元素，必填                                   |
| `theme`             | `dark` / `light`，决定视口配色                             |
| `createRenderer`    | 渲染表面工厂，默认创建真实 WebGL 渲染器；测试注入替身      |
| `onStats`           | 约每 500ms 回传真实渲染统计（FPS、绘制调用、三角面、相机） |
| `onError`           | WebGL 不可用等初始化失败时回传错误                         |
| `onPick`            | 左键点击拾取回调：命中给对象 ID，空白处给 null             |
| `onHover`           | 鼠标悬停回调                                               |
| `onTransformChange` | 变换手柄拖动回调：给出对象 ID 与新位姿                     |

`dispose()` 可重复调用；调用后渲染循环停止、监听器解除、画布移除。

## 6. 场景构建与相机计算（纯函数）

文件：`src/engines/renderer/sceneSetup.ts`、`src/engines/renderer/fitCamera.ts`

- `createScene(palette)`、`createCamera(aspect)`、`createLights()`、
  `createGrid(palette)`、`createAxes()`。
- `src/engines/geometry/primitiveGeometry.ts`：`createPrimitiveGeometry(type, parameters)`
  按类型与参数构建显示用几何体（三角网格近似，非精确 B-rep）。
- `src/engines/renderer/modelLayer.ts`：`ModelLayer.reconcile(objects)` 增量同步显示网格，
  `setSelected(id)` / `setHovered(id)` 维护高亮，`getPickableMeshes()` 给出参与拾取的可见网格，
  `setTheme(palette)` 跟随主题换色，`dispose()` 回收几何体与材质。
- `src/engines/renderer/picking.ts`：`toNormalizedPointer(clientX, clientY, rect)` 把屏幕坐标
  换算为归一化设备坐标，`pickObjectId(camera, pointer, candidates)` 射线求交返回对象 ID，
  两者均为纯函数，可独立单元测试。
- `computeFitPose(box, camera, direction?, margin?)`：返回适配包围盒所需的
  `{ position, target, distance }`，可直接单元测试。

## 7. 桌面桥接（Electron）

渲染进程通过 `window.em3d` 访问桌面能力，类型定义见 `src/types/electron.d.ts`，
统一入口为 `src/core/ipc/bridge.ts`。

``ts
interface Em3dBridge {
app: { getInfo(): Promise<Em3dRuntimeInfo> };
window: {
minimize(): Promise<void>;
maximize(): Promise<void>;
unmaximize(): Promise<void>;
toggleMaximize(): Promise<void>;
close(): Promise<void>;
isMaximized(): Promise<boolean>;
onCloseRequest(handler: () => void): () => void; // 主进程请求关闭时回调
confirmClose(): Promise<void>; // 确认可以关闭
};
project: {
openDialog(): Promise<{ canceled: boolean; filePath: string | null }>;
saveDialog(defaultName: string): Promise<{ canceled: boolean; filePath: string | null }>;
readFile(filePath: string): Promise<{ ok: boolean; content?: string; error?: string }>;
writeFile(filePath: string, content: string): Promise<{ ok: boolean; error?: string }>;
listRecent(): Promise<RecentProject[]>;
addRecent(entry: RecentProject): Promise<RecentProject[]>;
clearRecent(): Promise<RecentProject[]>;
writeAutosave(content: string, meta: AutosaveMeta): Promise<{ ok: boolean; error?: string }>;
readAutosave(): Promise<{ ok: boolean; available: boolean; content?: string; meta?: AutosaveMeta }>;
clearAutosave(projectId: string): Promise<{ ok: boolean }>;
confirmUnsavedChanges(projectName: string): Promise<'save' | 'discard' | 'cancel'>;
};
}

````

渲染进程必须通过 `getDesktopBridge()` 获取桥接对象，并在桥接缺失时优雅降级
（例如浏览器中直接打开页面时状态栏显示「浏览器预览模式」）。

## 8. IPC 通道

文件：`electron/ipc/channels.ts`

| 通道                                                                                   | 方向      | 说明                            |
| -------------------------------------------------------------------------------------- | --------- | ------------------------------- |
| `app:get-info`                                                                         | 渲染 → 主 | 获取应用版本与运行时信息        |
| `window:minimize` / `window:maximize` / `window:unmaximize` / `window:toggle-maximize` | 渲染 → 主 | 窗口控制                        |
| `window:close`                                                                         | 渲染 → 主 | 关闭窗口（菜单「文件 → 退出」） |
| `window:is-maximized`                                                                  | 渲染 → 主 | 查询窗口最大化状态              |
| `app:request-close`                                                                   | 主 → 渲染 | 请求渲染进程确认未保存的修改      |
| `app:confirm-close`                                                                   | 渲染 → 主 | 确认可以关闭窗口                |
| `project:open-dialog` / `project:save-dialog`                                        | 渲染 → 主 | 打开 / 保存文件对话框            |
| `project:read-file` / `project:write-file`                                           | 渲染 → 主 | 读取 / 原子写入工程文件          |
| `project:list-recent` / `project:add-recent` / `project:clear-recent`              | 渲染 → 主 | 最近工程列表                    |
| `project:write-autosave` / `project:read-autosave` / `project:clear-autosave`      | 渲染 → 主 | 自动保存副本                    |
| `project:confirm-unsaved`                                                             | 渲染 → 主 | 未保存更改确认框                |
| `cad:read-wasm`                                                                       | 渲染 → 主 | 读取 OpenCascade wasm 二进制    |
| `cad:import-step`                                                                     | 渲染 → 主 | 打开 STEP 文件并读取文本        |
| `cad:export-step`                                                                     | 渲染 → 主 | 保存对话框 + 原子写入 STEP 文件 |

## 9. 快捷键调度

文件：`src/core/commands/shortcuts.ts`（解析）、`src/core/commands/useKeyboardShortcuts.ts`（调度）

```ts
describeShortcut(event): string;        // 键盘事件 -> 'Ctrl+N'
canonicalizeShortcut(parts): string;   // 修饰键按固定顺序规范化
findCommandByShortcut(shortcut): CommandDefinition | undefined;
````

调度规则：

- 快捷键来自命令注册表的 `shortcut` 字段，菜单、工具栏、对话框共用同一份定义。
- 修饰键规范化后精确匹配，`Ctrl+Shift+N` 不会误触发 `Ctrl+N`。
- 已实现的命令直接执行；尚未实现的命令在状态栏显示「「命令名」预计 阶段 X 实现，当前不可用」，
  提示 4 秒后自动回到「就绪」，状态点同时变为警告色。
- 输入框、文本域、下拉框与可编辑区域内的按键不触发全局快捷键。
- 对话框打开期间忽略全局快捷键，避免与对话框交互冲突。

## 10. 工程文件核心模块（阶段 5）

文件：`src/core/project/`（纯函数，可独立单测）

```ts
// schema.ts
PROJECT_FILE_SCHEMA_VERSION;   // '1.0'
LEGACY_FLAT_SCHEMA_VERSION;    // '0.9'
PROJECT_FILE_EXTENSION;        // '.em3d'

// serializer.ts
serializeProjectFile(document, options?): string;   // 文档 → 文件文本（深拷贝）
parseProjectJson(raw): { ok: true; value } | { ok: false; errors: string[] };
suggestFileName(projectName): string;               // 推导默认文件名并补齐扩展名

// validator.ts
validateProjectFile(value): { ok: boolean; errors: string[]; warnings: string[] };

// migrations.ts
compareVersions(left, right): number;
detectSchemaVersion(value): string | null;
migrateProjectFile(value): { ok: boolean; errors: string[]; applied: string[]; file?: Em3dFile };

// index.ts
loadProjectFile(raw): ProjectLoadResult;            // 解析 → 迁移 → 校验
```

- `loadProjectFile` 是打开工程的唯一流程，任一环节失败都不会返回文档，
  调用方必须保持当前工程不变。
- `serializeProjectFile` 输出深拷贝：保存过程中继续修改文档不会影响已生成的文件内容。

## 11. 工程持久化应用服务（阶段 5）

文件：`src/modules/project/projectService.ts`

```ts
interface ProjectOperationResult {
  ok: boolean;
  errors: string[];
  message?: string;   // 成功或取消时的提示文案
}

type UnsavedOutcome = 'proceed' | 'cancel';

projectService.hasFilePath(): boolean;
projectService.newProject(name?): ProjectOperationResult;
projectService.save(): Promise<ProjectOperationResult>;
projectService.saveAs(): Promise<ProjectOperationResult>;
projectService.writeTo(filePath): Promise<ProjectOperationResult>;
projectService.open(): Promise<ProjectOperationResult>;
projectService.openPath(filePath): Promise<ProjectOperationResult>;
projectService.loadContent(raw, filePath | null): ProjectOperationResult;
projectService.refreshRecent(): Promise<void>;
projectService.registerRecent(filePath, name): Promise<void>;
projectService.clearRecent(): Promise<void>;
projectService.autosave(): Promise<ProjectOperationResult>;
projectService.checkRecovery(): Promise<RecoveryCandidate | null>;
projectService.restoreRecovery(candidate): ProjectOperationResult;
projectService.discardRecovery(candidate): Promise<void>;
projectService.confirmUnsavedChanges(): Promise<UnsavedOutcome>;
```

- 界面层读写工程文件的唯一入口；不直接调用 IPC，也不直接改文档结构。
- `save()` 在工程从未保存过时自动转入 `saveAs()`。
- `writeTo` 写入成功后清除未保存标记、登记最近工程并清理自动保存副本；
  写入失败时旧文件保持完整，文档状态不变。
- `confirmUnsavedChanges` 在用户选择「保存」但保存失败（或取消保存对话框）时
  一律返回 `cancel`，绝不丢弃数据。

## 12. 文档状态扩展（阶段 5）

文件：`src/stores/documentStore.ts`

| 字段 / 方法                    | 说明                                           |
| ------------------------------ | ---------------------------------------------- |
| `currentFilePath`              | 当前工程对应的磁盘文件路径，未保存过时为 null  |
| `markDirty()`                  | 标记工程存在未保存修改                         |
| `markSaved(filePath)`          | 记录保存路径并清除未保存标记                   |
| `loadDocument(document, path)` | 用磁盘内容整体替换当前工程，并清空选中状态     |
| `resetDocument(name)`          | 重置为空工程，同时清空文件路径                 |
| `replaceObjects(objects)`      | 整体替换模型对象列表（命令系统专用写入入口）， |

                                 选中对象不存在时同步清理选中状态 |

## 13. 可撤销命令核心模块（阶段 6）

文件：`src/core/history/`（纯领域模块，可独立单测）

```ts
// command.ts
interface CommandContext {
  getObjects(): ModelObject[];
  setObjects(objects: ModelObject[]): void;
  getSelectedObjectId(): string | null;
  setSelectedObjectId(id: string | null): void;
  markDirty(): void;
}

interface CommandResult {
  ok: boolean;
  errors: string[];
}

interface Command {
  readonly id: string;
  readonly label: string;
  readonly mergeGroup: string | null;
  execute(context: CommandContext): CommandResult;
  undo(context: CommandContext): CommandResult;
  mergeWith?(next: Command): boolean;
}

// history.ts
class CommandHistory {
  constructor(limit?: number); // 默认 100
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoLabel: string | null;
  readonly redoLabel: string | null;
  snapshot(): HistorySnapshot;
  execute(command: Command, context: CommandContext): CommandResult;
  undo(context: CommandContext): CommandResult;
  redo(context: CommandContext): CommandResult;
  clear(): void;
}
```

- 命令接口只声明 `execute` / `undo`，不接触任何具体状态容器；
  `CommandContext` 的实现由应用服务提供。
- `mergeGroup` 为 `null` 表示不参与合并；相同非空分组的相邻命令合并为一步。
- 历史栈为线性结构：撤销严格按相反顺序回退；
  执行失败不进栈，撤销失败时命令回到原位置。
- 具体命令：`CreateObjectCommand`、`DeleteObjectCommand`、
  `TransformObjectCommand`、`UpdateParametersCommand`、
  `RenameObjectCommand`、`SetVisibilityCommand`。

## 14. 编辑历史应用服务（阶段 6）

文件：`src/modules/history/historyService.ts`

```ts
interface HistoryResult extends CommandResult {
  label?: string;   // 被撤销 / 重做的命令名称
}

historyService.execute(command: Command): HistoryResult;
historyService.undo(): HistoryResult;
historyService.redo(): HistoryResult;
historyService.canUndo(): boolean;
historyService.canRedo(): boolean;
historyService.clear(): void;
```

- 界面层登记与回退文档修改的唯一入口；历史栈实例不对外暴露。
- 每次历史变化后把只读快照同步到 `useHistoryStore`，
  工具栏与菜单栏据此启用 / 禁用按钮。
- `clear()` 在新建工程、打开工程与恢复自动保存后调用。

## 15. 命令可用性判定（阶段 6）

文件：`src/core/commands/availability.ts`

```ts
interface CommandAvailability {
  canUndo: boolean;
  canRedo: boolean;
}

isCommandAvailable(id: CommandId, availability: CommandAvailability): boolean;
describeUnavailableReason(id: CommandId, availability: CommandAvailability): string;
```

- 未实现的命令永远不可用（界面标注「未实现」）。
- `edit.undo` / `edit.redo` 依赖历史状态：无内容可回退时按钮真正禁用，
  提示语为「没有可撤销的操作」/「没有可重做的操作」。

## 16. 单位换算模块（阶段 7）

文件：`src/core/units/units.ts`（纯领域模块，可独立单测）

基准单位：长度 mm、面积 mm²、体积 mm³、质量 kg、密度 g/cm³。

```ts
convertLength(value: number, from: LengthUnit, to: LengthUnit): number;
convertArea(value: number, from: AreaUnit, to: AreaUnit): number;
convertVolume(value: number, from: VolumeUnit, to: VolumeUnit): number;
convertMass(value: number, from: MassUnit, to: MassUnit): number;
convertDensity(value: number, from: DensityUnit, to: DensityUnit): number;

formatMeasurement(value: number, digits?: number): string;
formatWithUnit(value: number, unit: string, digits?: number): string;

volumeAlternatives(volumeMm3: number): Measurement[];
areaAlternatives(areaMm2: number): Measurement[];
massAlternatives(massKg: number): Measurement[];
densityAlternatives(densityGCm3: number): Measurement[];
```

- 这是全软件唯一知道换算关系的地方，其他模块不得自行换算。
- 备选单位只在数量级可读时出现（换算值落在 0.1 ~ 1e6 之间），
  避免界面出现 `0.0001 m³` 这类无阅读价值的数值。
- 非有限数值会抛出明确错误，不静默返回 0。

## 17. 材料模块（阶段 7）

文件：`src/core/materials/`（纯领域模块，可独立单测）

```ts
interface Material {
  id: string;
  name: string;
  grade: string;
  category: MaterialCategory;      // metal / plastic / wood / ceramic / composite
  properties: {
    density: number;               // g/cm³
    elasticModulus?: number;       // MPa
    poissonRatio?: number;         // 无量纲
    yieldStrength?: number;        // MPa
    thermalConductivity?: number;  // W/(m·K)
  };
  source: string;                  // 数据来源，必填
  scope: string;                   // 适用范围，必填
  notes?: string;
}

validateMaterial(value: unknown, label?: string): MaterialValidation;
validateMaterialLibrary(value: unknown): MaterialLibraryValidation;
getBuiltInMaterialLibrary(): { library: MaterialLibraryData; errors: string[] };
listBuiltInMaterials(): Material[];
findBuiltInMaterial(id: string): Material | null;
resolveMaterial(materialId: string | null, snapshots?: MaterialSnapshot[]): Material | null;
buildMaterialSnapshots(objects: ModelObject[], snapshots?: MaterialSnapshot[]): MaterialSnapshot[];
```

- 内置材料库来自 `materials/materials.json`，随应用打包。
- 校验失败时返回错误列表，不会把坏数据带入质量计算。
- 材料解析优先级：**工程快照 > 内置材料库**。

## 18. 几何属性模块（阶段 7）

文件：`src/core/properties/geometryProperties.ts`（纯领域模块，不依赖 Three.js）

```ts
interface GeometryProperties {
  volume: number;            // 解析体积（mm³），已计入缩放
  surfaceArea: number | null; // 解析表面积（mm²），无闭式解时为 null
  surfaceAreaNote: string | null;
  volumeScale: number;       // |sx·sy·sz|
  uniformScale: boolean;
}

computeGeometryProperties(
  type: PrimitiveType,
  parameters: PrimitiveParameters,
  transform?: Transform3D,
): GeometryProperties;

computeLocalCentroid(type: PrimitiveType, parameters: PrimitiveParameters): Vec3;
computeCentroid(type: PrimitiveType, parameters: PrimitiveParameters, transform?: Transform3D): Vec3;
computeMass(volumeMm3: number, densityGCm3: number): number; // 结果单位为克
```

- 结果来自**参数化定义的解析计算**，不是精确 B-rep 结果，界面必须如实标注。
- 非均匀缩放下球体 / 圆柱体 / 圆锥体的表面积没有闭式解，
  返回 `null` 并在 `surfaceAreaNote` 中说明原因。

## 19. 材料与工程属性应用服务（阶段 7）

文件：`src/modules/materials/materialService.ts`、`src/modules/properties/propertiesService.ts`

```ts
materialService.list(): Material[];
materialService.get(materialId: string | null): Material | null;
materialService.assign(objectId: string, materialId: string | null): MaterialOperationResult;
materialService.assignSelected(materialId: string | null): MaterialOperationResult;
materialService.libraryErrors(): string[];
materialService.categoryLabel(category: MaterialCategory): string;

propertiesService.getObjectProperties(object: ModelObject | null): ObjectEngineeringProperties | null;
propertiesService.getProjectSummary(objects: ModelObject[]): ProjectEngineeringSummary;
clearMeshMeasurementCache(): void;
```

- 材料分配经 `SetMaterialCommand` 进入撤销历史，可撤销、可重做。
- `getObjectProperties` 返回体积、表面积、网格实测值与偏差、重心、
  材料与质量；未指定材料时质量为 `null`。
- 网格实测结果按「类型 + 参数 + 缩放」缓存，参数变化时自动重新计算。

## 20. 草图核心模块（阶段 8）

文件：`src/core/sketch/`（纯领域模块，可独立单测）

```ts
// types.ts
interface SketchData {
  plane: 'xy' | 'xz' | 'yz';
  entities: (SketchLine | SketchCircle | SketchRectangle)[]; // 直线 / 圆 / 矩形
  constraints: SketchConstraint[];                           // 12 种约束
}
parsePointRef(ref: string): { entityId: string; pointKey: string }; // 'line-1.start'
cloneSketch(sketch: SketchData): SketchData;

// solver.ts
solveSketch(sketch: SketchData): {
  sketch: SketchData;        // 求解后的新草图（不修改原对象）
  converged: boolean;
  iterations: number;
  unsatisfied: string[];     // 未满足约束的错误信息
};
evaluateConstraint(sketch, constraint): boolean;
createFixConstraint(entityId, pointKey, point): SketchConstraint;

// view.ts（画布映射纯函数）
computeSketchBounds(sketch): SketchBounds;
buildSketchViewBox(bounds, padding?): SketchViewBox;   // SVG Y 轴翻转
clientToSketchPoint(clientX, clientY, rect, viewBox): SketchPoint;
listSketchPoints(sketch): SketchPointHandle[];        // 矩形仅角点可约束
createConstraintDraft(sketch, kind, entities, points, value?): SketchConstraintDraft;

// profile.ts（轮廓提取）
buildSketchProfiles(sketch): SketchProfile[]; // 外轮廓（面积最大）+ 内孔（圆或闭合回路）
mapSketchPoint(plane, point): Vec3;           // 草图平面 → 世界坐标
```

- 求解器为自研 Levenberg–Marquardt（中心差分数值雅可比 + 部分主元高斯消元），
  纯 TypeScript 无第三方依赖；非法输入不抛异常，进 `unsatisfied`。
- 半径 / 宽高类求解变量始终钳制为正值；`fix` 约束以硬钉实现。

## 21. CAD 核心模块（阶段 8）

文件：`src/core/cad/`（纯领域模块，可独立单测）

```ts
// types.ts
type FeatureType = 'extrude' | 'revolve';
interface FeatureDefinition { type: FeatureType; sketchId: string; axis?: FeatureAxis }
interface FeatureAxis { point: Vec3; direction: Vec3 }
type BooleanOperation = 'union' | 'difference' | 'intersection';
type SolidSource =
  | { type: 'boolean'; operation: BooleanOperation; firstObjectId: string; secondObjectId: string }
  | { type: 'imported'; step: string; fileName: string; solidIndex?: number };

// parameters.ts
listFeatureParameters(type, parameters): FeatureParameterEntry[];
validateFeatureParameters(type, input): { ok: true; parameters } | { ok: false; errors };

// signature.ts（依赖失效核心）
computeObjectSignature(object: ModelObject, objects: ModelObject[]): string;
listDependents(objectId: string, objects: ModelObject[]): ModelObject[];

// transform.ts
composeTransformMatrix(transform): Float64Array;  // R·S，与 Three.js XYZ 内旋一致
applyTransformToPoint / applyTransformToPoint(matrix, vec): Vec3;
isUniformScale(scale: Vec3): boolean;
```

- 签名递归聚合自身参数与依赖草图 / 布尔来源的签名，循环依赖返回 `cycle:<id>` 不死循环；
  签名变化即派生形状缓存失效（拉取式失效，见架构文档阶段 8 章节）。

## 22. 几何内核适配层（阶段 8）

文件：`src/engines/kernel/`（详见 ADR-0010 与架构文档阶段 8 章节）

```ts
// types.ts
interface GeometryKernel {
  readonly info: KernelInfo; // name / version / license
  createPrimitive(spec): KernelResult<KernelShape>;
  booleanOperation(op, first, second): KernelResult<KernelShape>;
  extrude(profile, distance, direction): KernelResult<KernelShape>;
  revolve(profile, axis, angleDeg): KernelResult<KernelShape>;
  transform(shape, transform): KernelResult<KernelShape>;
  measure(shape): KernelResult<KernelMeasurements>; // 精确体积 / 表面积（mm³ / mm²）
  tessellate(shape, deflection): KernelResult<KernelMeshData>;
  exportStep(shape): KernelResult<string>;
  importStep(text): KernelResult<KernelShape[]>;
  dispose(): void;
}

type KernelStatus = 'idle' | 'loading' | 'ready' | 'failed';
type KernelErrorCode =
  'NOT_READY' | 'INVALID_INPUT' | 'OPERATION_FAILED' | 'UNSUPPORTED' | 'INTERNAL';
type KernelResult<T> = { ok: true; value: T } | { ok: false; error: KernelError };

// GeometryKernelAdapter.ts
class GeometryKernelAdapter {
  ensureReady(): Promise<KernelResult<KernelInfo>>; // 并发共享同一次加载
  getStatus(): KernelStatus;
  getError(): KernelError | null;
  getInfo(): KernelInfo | null;
  isReady(): boolean;
  subscribe(listener): () => void;
  // GeometryKernel 全部方法原样转发，未就绪返回 NOT_READY
  setFactory(factory): void; // 仅测试注入
}
```

- `OcctKernel`（`occt/occtAdapter.ts`）是唯一接触 OpenCascade.js 绑定的实现；
  embind 重载绑定名（`_1` / `_3` / `_15`）均经真实 wasm 集成测试实测确认。
- STEP 交换在 Emscripten FS 中固定使用 `/e.stp`、`/i.stp` 短路径。

## 23. CAD 应用服务（阶段 8）

文件：`src/modules/cad/`

```ts
// kernelService.ts —— 内核状态门面
kernelService.ensureReady(): Promise<KernelResult<KernelInfo>>;
kernelService.getStatus(): KernelStatus;
kernelService.getError(): KernelError | null;
kernelService.getInfo(): KernelInfo | null;
kernelService.subscribe(listener): () => void;
kernelService.dispose(): void;
setKernelFactory(factory): void;   // 仅测试注入

// shapeService.ts —— 形状求值 + 三级缓存（键为求值签名）
shapeService.resolveShape(object, objects): KernelResult<KernelShape>;
shapeService.measure(object, objects): KernelResult<KernelMeasurements>;
shapeService.measureAll(objects): Map<string, KernelMeasurements>;
shapeService.prepareGeometries(objects): Promise<void>;  // 内核未就绪静默跳过
shapeService.getGeometry(object, objects): THREE.BufferGeometry | null; // 供 DisplayGeometryProvider
shapeService.clear(): void;

// cadService.ts —— 界面唯一入口（全部走可撤销命令）
cadService.createSketch(name?): CadResult<SketchModelObject>;       // 打开编辑器
cadService.updateSketch(objectId, sketch): CadResult<SketchModelObject>; // UpdateSketchCommand
cadService.createFeature(sketchId, type, options?): Promise<CadResult<FeatureModelObject>>;
cadService.booleanOperation(operation, firstId, secondId): Promise<CadResult<SolidModelObject>>;
cadService.importStep(): Promise<CadResult<SolidModelObject[]>>;
cadService.exportStep(objectId): Promise<CadResult<string>>;
cadService.getKernelStatus(): KernelStatus;
```

- `createFeature` / `booleanOperation` 都**先试算成功再写入文档**，
  求值失败明确报错，不留空对象。
- 布尔运算先把双方变换到世界坐标再运算，结果为世界坐标下的新实体。
- STEP 导入逐实体建对象，STEP 文本入库（按 `solidIndex` 区分多实体文件）。
- 组件 `useKernelStatus()`（`src/components/common/useKernelStatus.ts`）
  订阅内核状态，供状态栏与属性面板显示。

## 24. 仿真核心模块与应用服务（阶段 9 ~ 10）

文件：`src/core/simulation/`、`src/modules/simulation/`

```ts
// 阶段 9：网格数据、工况编辑与校验
parseMsh22(text: string): MshParseResult;             // MSH 2.2 ASCII → Tet4 + 表面三角形
groupTrianglesByEntity(triangles): GroupedSurface;    // 按几何面实体 tag 分组
computeMeshQuality(positions, tets): MeshQualitySummary;
validateSimulation(input): SimulationValidationResult; // 工况就绪性，错误阻断求解
createSimulationCase(meshObjectId): SimulationCase;
addFixedSupport(case, tags) / addForceLoad(case, tags, components) / addPressureLoad(case, tags, value);
removeCaseItem(case, itemId): SimulationCase;

// 阶段 9 应用服务（src/modules/simulation/）
checkGmsh(explicitPath?): Promise<GmshStatus>;
generateMeshForObject(objectId, elementSize, options?): Promise<GenerateMeshResult>;
buildMeshDataFromMsh(input): { ok: true; value: MeshData; warnings: string[] } | { ok: false; errors: string[] };
listMeshSourceObjects(document): ModelObject[];

// 阶段 9 纯函数（src/core/simulation/caseEditor.ts）
createSimulationCase(meshObjectId, name?): SimulationCase;
addFixedSupport(case, tags) / addForceLoad(case, tags, components) / addPressureLoad(case, tags, value);
removeCaseItem(case, itemId): SimulationCase;
computeCaseInputSignature(case): string;             // 工况输入签名（约束/载荷/求解设置内容）
duplicateSimulationCase(source): SimulationCase;     // 复制：新 ID、新条目 ID、名称加「副本」
renameSimulationCase(case, name): SimulationCase | null;

// 1.1.0 多工况服务（src/modules/simulation/caseService.ts）
listCases(): SimulationCase[];
getActiveCase(): SimulationCase | null;              // activeCaseId 失效时回退第一个工况
getCaseById(caseId): SimulationCase | null;
createCaseForMesh(meshObjectId, baseName?): CaseOperationResult & { createdCase? };
renameCase(caseId, name): CaseOperationResult;
duplicateCase(caseId): CaseOperationResult & { createdCase? };
deleteCase(caseId): CaseOperationResult;             // 该工况的全部结果一并删除（固定策略）
setActiveCase(caseId): CaseOperationResult;
ensureCaseForMesh(meshObjectId): SimulationCase;     // 已有工况时同时激活
saveSimulationCase(case): SaveCaseResult;            // 按 ID 新建或更新并激活；拒绝未知类型、空面组与非法数值
validateCurrentCase(document?): SimulationValidationResult;
clearSimulationCase(): void;

// 阶段 10：求解输入、结果解析与理论基准
buildSolverInput({ mesh, simulation, material }): SolverInputResult; // → CalculiX .inp 文本
parseFrd(text, expectedNodeCount?): FrdParseResult;   // DISP / STRESS → 位移与 von Mises 摘要
cantileverTheory(input): CantileverTheoryResult | null; // 悬臂梁解析解基准
relativeError(numerical, reference): number;

// 应用服务：界面唯一求解入口
validateCase(document, caseId?): SimulationValidationResult;
solveCase(document, caseId?): Promise<SolveCaseResult>; // 真实 ccx，不模拟结果；缺省求解激活工况
solveCurrentCase(): Promise<SolveCaseResult>;
checkSolver(): Promise<Em3dCalculixCheckResult>;
cancelSolve(jobId): Promise<boolean>;
```

`electron/preload.ts` 的 `window.em3d.simulation` 暴露：
`checkGmsh`、`generateMesh`、`checkCalculix`、`solve`、`cancelSolve`。
`analysis.mesh`（阶段 9）已启用：打开 `AnalysisDialog`，可完成 Gmsh 检测、网格生成、
质量查看、面组约束/载荷编辑与工况保存；网格对象在视口中显示为半透明表面加线框。
`analysis.solve`（阶段 10 完成核心链路，阶段 11 接入界面）已实现：真实调用 CalculiX，
成功后自动打开结果面板；未实现的功能仍由命令注册表 `planned` 状态统一禁用。

`documentStore.setSimulation(state)` 写入工程级仿真状态（1.1.0 起为多工况容器
`{ activeCaseId, cases[], results[] }`），删除网格或其源对象时自动清除引用它们的
工况与结果，避免打开工程后出现悬空引用。界面不得直接拼装求解器输入。

## 25. 分析结果与后处理（阶段 11）

### 结果数据模型：`src/core/simulation/resultModel.ts`

```ts
interface SimulationResult {
  meshObjectId: string;
  meshSourceSignature: string;   // 与当前网格不一致 → 结果过期
  solverVersion: string | null;
  solvedAt: string;
  nodeCount: number;
  tetCount: number;
  displacement: number[];        // 0 基节点索引，x,y,z 交错（mm）
  displacementMagnitude: number[];
  vonMises: number[] | null;     // 相邻单元应力平均（MPa）
  maxDisplacement / maxVonMises / minVonMises: ResultExtremeAtNode | null;
  warnings: string[];
}

buildSimulationResult(parsed, mesh, meta): SimulationResultBuild; // 1 基 FRD 编号 → 0 基索引
resultFieldValues(result, field): number[] | null;                // 场量取值
valuesRange(values): { min, max } | null;
isResultStale(result, mesh): { stale, reason };
RESULT_FIELD_LABELS / RESULT_FIELD_UNITS;                         // 场量名称与单位
```

FRD 节点号越界直接失败；单元号越界跳过并给出警告。结果只保存在会话内存
（`useResultStore`），不写入 `.em3d`。

### 后处理纯函数：`src/core/postprocess/`

```ts
// colormap.ts：jet 色带（蓝 → 红）
colorAt(t): RgbColor; colorForValue(v, min, max): RgbColor;
buildLegendGradient(sampleCount?): string;   // 图例 CSS 渐变
buildLegendTicks(min, max, count?): LegendTick[];

// csvExport.ts
buildDisplacementCsv(mesh, result): string;  // 节点号(1基)/坐标/UX..UZ/量值 (mm)
buildStressCsv(mesh, result): string | null; // 无应力结果时返回 null

// report.ts
buildAnalysisReport(input): string;          // Markdown：求解器/网格/材料/BC/极值/警告
```

### 应用服务：`src/modules/simulation/resultService.ts`（1.1.0 更新）

```ts
solveAndStore(): Promise<SolveOutcome>;   // 求解激活工况 → 结果建模 → 持久化 → 云图
getResultStatus(result): ResultStatusEvaluation;   // valid / stale / corrupt / missing
listHistory(caseId?): PersistedSimulationResult[]; // 历史结果（从新到旧）
viewResult(resultId): { ok, errors };              // 查看历史结果（过期不显示云图）
deleteResult(resultId): { ok, errors, message? };  // 删除一条历史结果
compareHistory(leftId, rightId): { ok, errors, comparison? }; // 极值与网格规模对比
restoreResultsFromDocument(): void;        // 打开工程后恢复结果面板与云图
syncResultOverlay(): void;                // 结果/场量/比例/网格变化时重建云图
clearResultOverlay(): void; resetResults(): void;
exportDisplacementCsv(): Promise<ExportOutcome>;   // 过期 / 损坏结果明确拒绝导出
exportStressCsv(): Promise<ExportOutcome>;
exportAnalysisReport(): Promise<ExportOutcome>;
```

### 渲染层

- `engines/geometry/resultDisplayGeometry.ts`：`createResultSurfaceGeometry(mesh, result,
field, scale)` 生成变形 + 顶点色几何，并返回场量范围；不修改 `MeshData` 与结果数据。
- `ModelLayer.setResultOverlay(objectId, geometry | null)`：云图覆盖层的生命周期由
  渲染层管理（替换 / 清除时释放 GPU 资源）；覆盖层存在时隐藏半透明表面、保留线框。
- `ViewportEngine.setResultOverlay` → `viewportController.setResultOverlay`。

### 状态存储：`src/stores/resultStore.ts`

| 字段               | 说明                                        |
| ------------------ | ------------------------------------------- |
| `result`           | 最近一次真实求解结果；null 表示无结果       |
| `log`              | 最近一次求解日志（失败也保留）              |
| `field`            | 云图场量（位移量值 / 分量 / von Mises）     |
| `deformationScale` | 变形比例，1 = 真实比例，0 = 不变形，上限 20 |
| `overlayVisible`   | 是否在视口显示云图                          |

### IPC 与导出

`sim:export-result` 通道：渲染进程提交「内容 + 默认文件名」，主进程弹出保存对话框
（CSV / Markdown 过滤器）并原子写入；preload 暴露为
`window.em3d.simulation.exportResult(content, defaultName)`。

## 26. 统一错误分类与日志规范（1.0.1）

核心模块 `src/core/errors/appError.ts` 定义应用级错误码，几何内核沿用既有
`GeometryKernelError`（`NOT_READY` 映射 `KERNEL_NOT_READY`，`OPERATION_FAILED`
映射 `KERNEL_OPERATION_FAILED`），不另建第二套内核错误体系。

| 错误码                    | 含义                                       | 主要产出位置                                             |
| ------------------------- | ------------------------------------------ | -------------------------------------------------------- |
| `VALIDATION_ERROR`        | 输入校验失败（参数非法、工况未就绪等）     | simulationService / meshService / caseEditor             |
| `PROJECT_IO_ERROR`        | 工程文件读写失败（磁盘、权限、体积超限）   | projectService（主进程 `readProjectFile` 含 256MB 上限） |
| `PROJECT_FORMAT_ERROR`    | 工程文件解析 / 迁移 / 校验失败             | projectService.loadContent                               |
| `KERNEL_NOT_READY`        | 几何内核未就绪                             | kernelService / meshService                              |
| `KERNEL_OPERATION_FAILED` | 内核运算失败                               | meshService / cadService（沿用内核错误）                 |
| `MESH_GENERATION_FAILED`  | Gmsh 网格生成失败                          | meshService                                              |
| `SOLVER_NOT_FOUND`        | 未检测到 CalculiX                          | 主进程 solver IPC                                        |
| `SOLVER_FAILED`           | 求解器运行失败（退出码异常、进程异常终止） | 主进程 solver IPC                                        |
| `SOLVER_TIMEOUT`          | 求解超时（默认 300s，主进程终止）          | 主进程 solver IPC                                        |
| `SOLVER_CANCELLED`        | 求解被用户取消                             | 主进程 solver IPC（取消登记表）                          |
| `RESULT_PARSE_FAILED`     | FRD 结果解析失败                           | simulationService                                        |
| `RESULT_STALE`            | 结果已过期                                 | resultModel 过期判定（1.1.0 扩展）                       |

约定：

- 服务层失败结果带可选 `errorCode` 字段；界面只展示 `errors` 中的中文消息，
  不展示错误码、堆栈与诊断上下文。
- 求解被取消时状态栏提示「求解已取消」（idle 色调），不伪装成求解失败。
- 主进程 `electron/ipc/solverErrors.ts` 对失败原因归类（取消 > 超时 > 退出码异常），
  归类逻辑为纯函数并有单元测试。
- 日志：`logAppError(scope, error, context)` 输出 `[EM3D][scope] stage=... code=...`
  与明确给定的非敏感上下文；堆栈只进控制台，不进入用户提示。
- 主进程 `readProjectFile` 在读取前检查体积，超过 256MB 拒绝并返回明确中文错误
  （纯函数模块 `electron/ipc/fileLimits.ts`，含边界测试）。
