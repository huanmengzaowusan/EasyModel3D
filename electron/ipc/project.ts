/**
 * 工程文件相关的 IPC 处理器。
 *
 * 主进程不信任渲染进程传入的任意值：路径与内容都做类型检查，
 * 失败时返回结构化错误，由渲染进程转成用户可读的提示。
 */

import { BrowserWindow, ipcMain } from 'electron';
import { IPC_CHANNELS } from './channels';
import {
  addRecentProject,
  clearAutosave,
  clearRecentProjects,
  confirmUnsavedChanges,
  loadRecentProjects,
  readAutosave,
  readProjectFile,
  showOpenProjectDialog,
  showSaveProjectDialog,
  writeAutosave,
  writeProjectFile,
} from './projectFile';
import type { AutosaveMeta, RecentProjectEntry } from './types';

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** 注册工程文件相关的全部 IPC 处理器。 */
export function registerProjectIpcHandlers(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(
    IPC_CHANNELS.projectOpenDialog,
    async (): Promise<{ canceled: boolean; filePath: string | null }> =>
      showOpenProjectDialog(getWindow()),
  );

  ipcMain.handle(
    IPC_CHANNELS.projectSaveDialog,
    async (
      _event,
      defaultName: unknown,
    ): Promise<{ canceled: boolean; filePath: string | null }> => {
      const name = isNonEmptyString(defaultName) ? defaultName : '未命名工程.em3d';
      return showSaveProjectDialog(getWindow(), name);
    },
  );

  ipcMain.handle(IPC_CHANNELS.projectReadFile, async (_event, filePath: unknown) => {
    if (!isNonEmptyString(filePath)) {
      return { ok: false, error: '文件路径无效' };
    }
    return readProjectFile(filePath);
  });

  ipcMain.handle(
    IPC_CHANNELS.projectWriteFile,
    async (_event, filePath: unknown, content: unknown) => {
      if (!isNonEmptyString(filePath)) {
        return { ok: false, error: '文件路径无效' };
      }
      if (typeof content !== 'string') {
        return { ok: false, error: '文件内容无效' };
      }
      return writeProjectFile(filePath, content);
    },
  );

  ipcMain.handle(IPC_CHANNELS.projectListRecent, async () => loadRecentProjects());

  ipcMain.handle(IPC_CHANNELS.projectAddRecent, async (_event, entry: unknown) => {
    if (typeof entry !== 'object' || entry === null) {
      return loadRecentProjects();
    }
    const candidate = entry as Record<string, unknown>;
    if (!isNonEmptyString(candidate['path']) || !isNonEmptyString(candidate['name'])) {
      return loadRecentProjects();
    }
    const record: RecentProjectEntry = {
      path: candidate['path'],
      name: candidate['name'],
      openedAt: isNonEmptyString(candidate['openedAt'])
        ? candidate['openedAt']
        : new Date().toISOString(),
    };
    return addRecentProject(record);
  });

  ipcMain.handle(IPC_CHANNELS.projectClearRecent, async () => clearRecentProjects());

  ipcMain.handle(
    IPC_CHANNELS.projectWriteAutosave,
    async (_event, content: unknown, meta: unknown) => {
      if (typeof content !== 'string') {
        return { ok: false, available: false, error: '自动保存内容无效' };
      }
      if (typeof meta !== 'object' || meta === null) {
        return { ok: false, available: false, error: '自动保存元信息无效' };
      }
      const candidate = meta as Record<string, unknown>;
      if (!isNonEmptyString(candidate['projectId'])) {
        return { ok: false, available: false, error: '自动保存元信息缺少工程 ID' };
      }
      const record: AutosaveMeta = {
        projectId: candidate['projectId'],
        projectName: isNonEmptyString(candidate['projectName'])
          ? candidate['projectName']
          : '未命名工程',
        filePath: isNonEmptyString(candidate['filePath']) ? candidate['filePath'] : null,
      };
      return writeAutosave(content, record);
    },
  );

  ipcMain.handle(IPC_CHANNELS.projectReadAutosave, async () => readAutosave());

  ipcMain.handle(IPC_CHANNELS.projectClearAutosave, async (_event, projectId: unknown) => {
    if (isNonEmptyString(projectId)) {
      await clearAutosave(projectId);
    }
    return { ok: true };
  });

  ipcMain.handle(IPC_CHANNELS.projectConfirmUnsaved, async (_event, projectName: unknown) =>
    confirmUnsavedChanges(getWindow(), isNonEmptyString(projectName) ? projectName : '未命名工程'),
  );
}
