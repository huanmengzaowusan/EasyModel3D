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

## 2. 状态存储

### useUiStore

| 字段                                | 说明                                              |
| ----------------------------------- | ------------------------------------------------- |
| `treeVisible` / `propertiesVisible` | 左右面板是否显示                                  |
| `treeWidth` / `propertiesWidth`     | 面板宽度，限制在 200 - 520 px                     |
| `activeTool`                        | 当前工具：`select` / `sketch` / `extrude` / `cut` |
| `theme`                             | `dark` / `light`                                  |
| `statusMessage`                     | 状态栏文案                                        |
| `statusTone`                        | `idle` / `warning` / `success`                    |
| `cameraPosition`                    | 视口回填的相机坐标，未启动视口时为 `null`         |

方法：`toggleTree`、`toggleProperties`、`resetLayout`、`setTreeWidth`、`setPropertiesWidth`、
`setActiveTool`、`setTheme`、`toggleTheme`、`setStatusMessage`、`setCameraPosition`。

### useDocumentStore

| 字段               | 说明                              |
| ------------------ | --------------------------------- |
| `document`         | 当前工程文档（`ProjectDocument`） |
| `selectedObjectId` | 当前选中对象 ID，可为空           |
| `dirty`            | 是否有未保存修改                  |

方法：`selectObject`、`setProjectName`、`resetDocument`。

## 3. 领域类型

文件：`src/core/types/document.ts`

- `ProjectDocument`：工程文档。
- `ModelObject`：模型对象（primitive / solid / mesh / sketch / feature）。
- `Transform3D`：位置、旋转、缩放。
- `createId(prefix)`：生成带前缀的唯一 ID。
- `createEmptyProject(name)`：创建空工程。
- `groupObjectsByKind(objects)`：按模型树分类归组。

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
```

视口未挂载或 WebGL 不可用时，所有方法安全返回失败值，由调用方给出明确提示。

## 5. 渲染引擎接口

文件：`src/engines/renderer/ViewportEngine.ts`

```ts
class ViewportEngine {
  constructor(options: ViewportEngineOptions);

  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly contentRoot: THREE.Group; // 模型内容根节点，阶段 3 起放真实对象
  readonly error: Error | null; // 初始化失败原因
  readonly ready: boolean;

  getCameraInfo(): CameraInfo;
  resetView(): void;
  fitToContent(): void;
  setGridVisible(visible: boolean): void;
  isGridVisible(): boolean;
  toggleGrid(): boolean;
  setAxesVisible(visible: boolean): void;
  isAxesVisible(): boolean;
  toggleAxes(): boolean;
  setTheme(theme: ViewportThemeName): void;
  dispose(): void; // 释放渲染循环、监听器、控制器、几何体、材质与渲染器
}
```

构造选项：

| 选项             | 说明                                                       |
| ---------------- | ---------------------------------------------------------- |
| `container`      | 承载画布的容器元素，必填                                   |
| `theme`          | `dark` / `light`，决定视口配色                             |
| `createRenderer` | 渲染表面工厂，默认创建真实 WebGL 渲染器；测试注入替身      |
| `onStats`        | 约每 500ms 回传真实渲染统计（FPS、绘制调用、三角面、相机） |
| `onError`        | WebGL 不可用等初始化失败时回传错误                         |

`dispose()` 可重复调用；调用后渲染循环停止、监听器解除、画布移除。

## 6. 场景构建与相机计算（纯函数）

文件：`src/engines/renderer/sceneSetup.ts`、`src/engines/renderer/fitCamera.ts`

- `createScene(palette)`、`createCamera(aspect)`、`createLights()`、
  `createGrid(palette)`、`createAxes()`、`createTestCube(palette)`。
- `computeFitPose(box, camera, direction?, margin?)`：返回适配包围盒所需的
  `{ position, target, distance }`，可直接单元测试。

## 7. 桌面桥接（Electron）

渲染进程通过 `window.em3d` 访问桌面能力，类型定义见 `src/types/electron.d.ts`，
统一入口为 `src/core/ipc/bridge.ts`。

```ts
interface Em3dBridge {
  app: { getInfo(): Promise<Em3dRuntimeInfo> };
  window: {
    minimize(): Promise<void>;
    maximize(): Promise<void>;
    unmaximize(): Promise<void>;
    toggleMaximize(): Promise<void>;
    close(): Promise<void>;
    isMaximized(): Promise<boolean>;
  };
}
```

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

## 9. 快捷键调度

文件：`src/core/commands/shortcuts.ts`（解析）、`src/core/commands/useKeyboardShortcuts.ts`（调度）

```ts
describeShortcut(event): string;        // 键盘事件 -> 'Ctrl+N'
canonicalizeShortcut(parts): string;   // 修饰键按固定顺序规范化
findCommandByShortcut(shortcut): CommandDefinition | undefined;
```

调度规则：

- 快捷键来自命令注册表的 `shortcut` 字段，菜单、工具栏、对话框共用同一份定义。
- 修饰键规范化后精确匹配，`Ctrl+Shift+N` 不会误触发 `Ctrl+N`。
- 已实现的命令直接执行；尚未实现的命令在状态栏显示「「命令名」预计 阶段 X 实现，当前不可用」，
  提示 4 秒后自动回到「就绪」，状态点同时变为警告色。
- 输入框、文本域、下拉框与可编辑区域内的按键不触发全局快捷键。
- 对话框打开期间忽略全局快捷键，避免与对话框交互冲突。
