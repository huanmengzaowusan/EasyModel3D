/**
 * 分析结果导出的 IPC 处理器（主进程侧，阶段 11）。
 *
 * 渲染进程只提交「文件内容 + 默认文件名」，磁盘访问全部留在主进程：
 * 弹出保存对话框（CSV / Markdown 过滤器），写入沿用原子替换策略，
 * 失败时不产生半个文件。
 */

import { app, dialog, ipcMain, type BrowserWindow } from 'electron';
import path from 'node:path';
import { IPC_CHANNELS } from './channels';
import { writeFileAtomic } from './projectFile';

/** 允许的导出扩展名与对应的过滤器名称。 */
const EXPORT_FILTERS = [
  { name: 'CSV 数据表', extensions: ['csv'] },
  { name: 'Markdown 报告', extensions: ['md', 'markdown'] },
  { name: '所有文件', extensions: ['*'] },
];

/** 弹出保存对话框并原子写入导出内容。 */
export async function exportResultFile(
  win: BrowserWindow | null,
  content: string,
  defaultName: string,
): Promise<{ ok: boolean; canceled: boolean; filePath?: string; error?: string }> {
  const safeName = defaultName.replace(/[\\/:*?"<>|]/g, '_').trim() || '分析结果.csv';
  const options = {
    title: '导出分析结果',
    buttonLabel: '导出',
    defaultPath: path.join(app.getPath('documents'), safeName),
    filters: EXPORT_FILTERS,
  };
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) {
    return { ok: true, canceled: true };
  }
  try {
    await writeFileAtomic(result.filePath, content);
    return { ok: true, canceled: false, filePath: result.filePath };
  } catch (error) {
    return {
      ok: false,
      canceled: false,
      error: `导出分析结果失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** 注册结果导出的 IPC 处理器。 */
export function registerResultExportIpcHandlers(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(
    IPC_CHANNELS.simExportResult,
    async (_event, content: unknown, defaultName: unknown) => {
      if (typeof content !== 'string' || content.length === 0) {
        return { ok: false, canceled: false, error: '导出内容无效' };
      }
      const name =
        typeof defaultName === 'string' && defaultName.trim() !== ''
          ? defaultName
          : '分析结果.csv';
      return exportResultFile(getWindow(), content, name);
    },
  );
}
