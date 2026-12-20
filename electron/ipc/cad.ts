/**
 * 参数化 CAD 相关的 IPC 处理器（主进程侧）。
 *
 * 职责：
 * - 把几何内核的 wasm 二进制读出来交给渲染进程（渲染进程没有 Node 权限）；
 * - 承担 STEP 文件的选择与读写，文件操作全部留在主进程；
 * - 写入沿用工程文件的原子替换策略，失败时不会留下半个文件。
 */

import { app, dialog, ipcMain, type BrowserWindow } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IPC_CHANNELS } from './channels';
import { writeFileAtomic } from './projectFile';

/** STEP 文件扩展名。 */
const STEP_EXTENSIONS = ['step', 'stp'];

/** 内核 wasm 在构建产物中的文件名（与 vite.config.ts 的资源命名规则一致）。 */
const PACKAGED_WASM_FILE = path.join('..', 'renderer', 'assets', 'opencascade.wasm');

/**
 * 定位几何内核的 wasm 文件。
 *
 * - 打包后：位于渲染进程构建产物中；
 * - 开发时：位于 node_modules 里。
 */
export function resolveOcctWasmPath(): string {
  const packaged = path.join(__dirname, PACKAGED_WASM_FILE);
  const development = path.join(
    app.getAppPath(),
    'node_modules',
    'opencascade.js',
    'dist',
    'opencascade.wasm.wasm',
  );
  // 开发模式下渲染进程构建产物尚未生成，直接使用 node_modules 中的 wasm。
  return app.isPackaged ? packaged : development;
}

/** 读取几何内核 wasm 二进制。 */
export async function readOcctWasm(): Promise<{ ok: boolean; data?: Uint8Array; error?: string }> {
  const candidates = [
    path.join(__dirname, PACKAGED_WASM_FILE),
    path.join(
      app.getAppPath(),
      'node_modules',
      'opencascade.js',
      'dist',
      'opencascade.wasm.wasm',
    ),
  ];
  for (const candidate of candidates) {
    try {
      const data = await fs.readFile(candidate);
      return { ok: true, data: new Uint8Array(data) };
    } catch {
      // 尝试下一个候选路径。
    }
  }
  return {
    ok: false,
    error: '找不到几何内核二进制（opencascade.wasm），请重新安装依赖后再试',
  };
}

/** 弹出 STEP 文件选择框并读取内容。 */
export async function importStepFile(
  win: BrowserWindow | null,
): Promise<{
  ok: boolean;
  canceled: boolean;
  content?: string;
  fileName?: string;
  filePath?: string;
  error?: string;
}> {
  const options = {
    title: '导入 STEP',
    buttonLabel: '导入',
    properties: ['openFile'] as const,
    filters: [
      { name: 'STEP 文件', extensions: STEP_EXTENSIONS },
      { name: '所有文件', extensions: ['*'] },
    ],
  };
  const result = win
    ? await dialog.showOpenDialog(win, { ...options, properties: ['openFile'] })
    : await dialog.showOpenDialog({ ...options, properties: ['openFile'] });
  if (result.canceled || !result.filePaths[0]) {
    return { ok: true, canceled: true };
  }
  try {
    const filePath = result.filePaths[0];
    const content = await fs.readFile(filePath, 'utf8');
    return { ok: true, canceled: false, content, fileName: path.basename(filePath), filePath };
  } catch (error) {
    return {
      ok: false,
      canceled: false,
      error: `读取 STEP 文件失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** 弹出保存对话框并写入 STEP 内容。 */
export async function exportStepFile(
  win: BrowserWindow | null,
  content: string,
  defaultName: string,
): Promise<{ ok: boolean; canceled: boolean; filePath?: string; error?: string }> {
  const safeName = defaultName.replace(/[\\/:*?"<>|]/g, '_').trim() || 'model.step';
  const options = {
    title: '导出 STEP',
    buttonLabel: '导出',
    defaultPath: path.join(app.getPath('documents'), safeName),
    filters: [{ name: 'STEP 文件', extensions: STEP_EXTENSIONS }],
  };
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) {
    return { ok: true, canceled: true };
  }
  const filePath = STEP_EXTENSIONS.some((extension) =>
    result.filePath.toLowerCase().endsWith('.' + extension),
  )
    ? result.filePath
    : result.filePath + '.step';
  try {
    await writeFileAtomic(filePath, content);
    return { ok: true, canceled: false, filePath };
  } catch (error) {
    return {
      ok: false,
      canceled: false,
      error: `导出 STEP 失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** 注册 CAD 相关的 IPC 处理器。 */
export function registerCadIpcHandlers(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC_CHANNELS.cadReadWasm, async () => readOcctWasm());

  ipcMain.handle(IPC_CHANNELS.cadImportStep, async () => importStepFile(getWindow()));

  ipcMain.handle(
    IPC_CHANNELS.cadExportStep,
    async (_event, content: unknown, defaultName: unknown) => {
      if (typeof content !== 'string') {
        return { ok: false, canceled: false, error: 'STEP 内容无效' };
      }
      const name = typeof defaultName === 'string' && defaultName.trim() !== ''
        ? defaultName
        : 'model.step';
      return exportStepFile(getWindow(), content, name);
    },
  );
}
