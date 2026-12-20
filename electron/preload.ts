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
  },
} as const;

contextBridge.exposeInMainWorld('em3d', em3dApi);
