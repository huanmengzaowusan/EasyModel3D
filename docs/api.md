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

## 2. 状态存储

### useUiStore

| 字段                                | 说明                                              |
| ----------------------------------- | ------------------------------------------------- |
| `treeVisible` / `propertiesVisible` | 左右面板是否显示                                  |
| `treeWidth` / `propertiesWidth`     | 面板宽度，限制在 200 - 520 px                     |
| `activeTool`                        | 当前工具：`select` / `sketch` / `extrude` / `cut` |
| `theme`                             | `dark` / `light`                                  |
| `statusMessage`                     | 状态栏文案                                        |

方法：`toggleTree`、`toggleProperties`、`resetLayout`、`setTreeWidth`、`setPropertiesWidth`、
`setActiveTool`、`setTheme`、`toggleTheme`、`setStatusMessage`。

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

## 4. 桌面桥接（Electron）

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

## 5. IPC 通道

文件：`electron/ipc/channels.ts`

| 通道                                                                                   | 方向      | 说明                            |
| -------------------------------------------------------------------------------------- | --------- | ------------------------------- |
| `app:get-info`                                                                         | 渲染 → 主 | 获取应用版本与运行时信息        |
| `window:minimize` / `window:maximize` / `window:unmaximize` / `window:toggle-maximize` | 渲染 → 主 | 窗口控制                        |
| `window:close`                                                                         | 渲染 → 主 | 关闭窗口（菜单「文件 → 退出」） |
| `window:is-maximized`                                                                  | 渲染 → 主 | 查询窗口最大化状态              |
