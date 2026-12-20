import { BrowserWindow, app, ipcMain } from 'electron';
import { IPC_CHANNELS } from './channels';
import { registerProjectIpcHandlers } from './project';
import { registerCadIpcHandlers } from './cad';
import { registerSimulationIpcHandlers } from './simulation';
import { registerSolverIpcHandlers } from './solver';
import { registerResultExportIpcHandlers } from './resultExport';
import { confirmClose } from './windowClose';
import type { AppRuntimeInfo } from './types';

/**
 * 注册所有 IPC 处理器。
 * 安全约定：渲染进程只能通过 preload 暴露的受控 API 调用此处，主进程不信任渲染进程入参。
 */
export function registerIpcHandlers(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC_CHANNELS.appGetInfo, (): AppRuntimeInfo => ({
    appVersion: app.getVersion(),
    platform: process.platform,
    electronVersion: process.versions.electron ?? '',
    chromeVersion: process.versions.chrome ?? '',
    nodeVersion: process.versions.node ?? '',
  }));

  ipcMain.handle(IPC_CHANNELS.appConfirmClose, () => {
    confirmClose(getWindow);
  });

  ipcMain.handle(IPC_CHANNELS.windowMinimize, () => {
    getWindow()?.minimize();
  });

  ipcMain.handle(IPC_CHANNELS.windowMaximize, () => {
    const win = getWindow();
    if (!win) return;
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });

  ipcMain.handle(IPC_CHANNELS.windowUnmaximize, () => {
    getWindow()?.unmaximize();
  });

  ipcMain.handle(IPC_CHANNELS.windowToggleMaximize, () => {
    const win = getWindow();
    if (!win) return;
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });

  ipcMain.handle(IPC_CHANNELS.windowClose, () => {
    getWindow()?.close();
  });

  ipcMain.handle(IPC_CHANNELS.windowIsMaximized, () => {
    return getWindow()?.isMaximized() ?? false;
  });

  registerProjectIpcHandlers(getWindow);
  registerCadIpcHandlers(getWindow);
  registerSimulationIpcHandlers();
  registerSolverIpcHandlers();
  registerResultExportIpcHandlers(getWindow);
}
