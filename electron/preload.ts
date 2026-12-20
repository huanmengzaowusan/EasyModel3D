import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS } from './ipc/channels';

/**
 * 预加载脚本：在隔离上下文中暴露最小受控 API。
 * 渲染进程无法直接访问 Node.js（contextIsolation=true, nodeIntegration=false）。
 */
const em3dApi = {
  app: {
    getInfo: () => ipcRenderer.invoke(IPC_CHANNELS.appGetInfo),
  },
  window: {
    minimize: () => ipcRenderer.invoke(IPC_CHANNELS.windowMinimize),
    maximize: () => ipcRenderer.invoke(IPC_CHANNELS.windowMaximize),
    unmaximize: () => ipcRenderer.invoke(IPC_CHANNELS.windowUnmaximize),
    toggleMaximize: () => ipcRenderer.invoke(IPC_CHANNELS.windowToggleMaximize),
    close: () => ipcRenderer.invoke(IPC_CHANNELS.windowClose),
    isMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.windowIsMaximized),
    /** 主进程请求关闭窗口时回调渲染进程，返回取消订阅函数。 */
    onCloseRequest: (handler: () => void) => {
      const listener = (): void => handler();
      ipcRenderer.on(IPC_CHANNELS.appRequestClose, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.appRequestClose, listener);
      };
    },
    /** 渲染进程确认可以关闭（已完成保存或用户选择放弃）。 */
    confirmClose: () => ipcRenderer.invoke(IPC_CHANNELS.appConfirmClose),
  },
  project: {
    openDialog: () => ipcRenderer.invoke(IPC_CHANNELS.projectOpenDialog),
    saveDialog: (defaultName: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectSaveDialog, defaultName),
    readFile: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.projectReadFile, filePath),
    writeFile: (filePath: string, content: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectWriteFile, filePath, content),
    listRecent: () => ipcRenderer.invoke(IPC_CHANNELS.projectListRecent),
    addRecent: (entry: { path: string; name: string; openedAt: string }) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectAddRecent, entry),
    clearRecent: () => ipcRenderer.invoke(IPC_CHANNELS.projectClearRecent),
    writeAutosave: (
      content: string,
      meta: { projectId: string; projectName: string; filePath: string | null },
    ) => ipcRenderer.invoke(IPC_CHANNELS.projectWriteAutosave, content, meta),
    readAutosave: () => ipcRenderer.invoke(IPC_CHANNELS.projectReadAutosave),
    clearAutosave: (projectId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectClearAutosave, projectId),
    confirmUnsavedChanges: (projectName: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.projectConfirmUnsaved, projectName),
  },
  kernel: {
    /** 读取几何内核的 wasm 二进制（渲染进程没有文件读权限）。 */
    readWasmBinary: () => ipcRenderer.invoke(IPC_CHANNELS.cadReadWasm),
    /** 选择并读取 STEP 文件。 */
    importStep: () => ipcRenderer.invoke(IPC_CHANNELS.cadImportStep),
    /** 保存 STEP 文件。 */
    exportStep: (content: string, defaultName: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.cadExportStep, content, defaultName),
  },
  simulation: {
    /** 检测 gmsh 是否可用（可传入显式路径）。 */
    checkGmsh: (explicitPath?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.simCheckGmsh, explicitPath),
    /** 生成网格：写入临时 STEP 并调用 gmsh CLI。 */
    generateMesh: (request: {
      stepText: string;
      elementSize: number;
      timeoutMs?: number;
      gmshPath?: string;
    }) => ipcRenderer.invoke(IPC_CHANNELS.simGenerateMesh, request),
    /** 检测 CalculiX 是否可用（可传入显式路径）。 */
    checkCalculix: (explicitPath?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.simCheckCalculix, explicitPath),
    /** 真实运行 CalculiX：只接受已生成的 .inp 文本。 */
    solve: (request: {
      jobId: string;
      jobName: string;
      inpText: string;
      timeoutMs?: number;
      ccxPath?: string;
      keepFiles?: boolean;
    }) => ipcRenderer.invoke(IPC_CHANNELS.simRunSolver, request),
    /** 取消正在运行的求解任务。 */
    cancelSolve: (jobId: string) => ipcRenderer.invoke(IPC_CHANNELS.simCancelSolver, jobId),
    /** 导出分析结果（CSV / 报告）：弹出保存对话框并原子写入。 */
    exportResult: (content: string, defaultName: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.simExportResult, content, defaultName),
  },
} as const;

contextBridge.exposeInMainWorld('em3d', em3dApi);
