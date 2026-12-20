/**
 * 工程文件的磁盘操作（主进程侧）。
 *
 * 渲染进程不允许直接访问文件系统，所有读写都必须经过这里：
 * - 写入采用「临时文件 + 原子替换」，失败时旧文件保持完整；
 * - 最近工程列表与自动保存副本存放在用户数据目录，不污染工程目录；
 * - 自动保存副本与用户手动保存的文件路径分离，绝不覆盖手动保存的结果。
 */

import { app, dialog, type BrowserWindow } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  PROJECT_FILE_EXTENSION,
  type AutosaveEntry,
  type AutosaveMeta,
  type AutosaveReadResult,
  type FileReadResult,
  type FileWriteResult,
  type RecentProjectEntry,
  type UnsavedDecision,
} from './types';
import { isProjectFileTooLarge, projectFileTooLargeError } from './fileLimits';

/** 最近工程列表文件名。 */
const RECENT_FILE_NAME = 'recent-projects.json';

/** 自动保存目录名。 */
const AUTOSAVE_DIR_NAME = 'autosave';

/** 自动保存索引文件名。 */
const AUTOSAVE_INDEX_NAME = 'index.json';

/** 最近工程列表最大条数。 */
export const MAX_RECENT_PROJECTS = 10;

function userDataDir(): string {
  return app.getPath('userData');
}

function recentProjectsPath(): string {
  return path.join(userDataDir(), RECENT_FILE_NAME);
}

function autosaveDir(): string {
  return path.join(userDataDir(), AUTOSAVE_DIR_NAME);
}

function autosaveIndexPath(): string {
  return path.join(autosaveDir(), AUTOSAVE_INDEX_NAME);
}

/** 工程 ID 只用于文件名，需过滤掉路径分隔符等非法字符。 */
function autosaveSlotPath(projectId: string): string {
  const safe = projectId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(autosaveDir(), safe + PROJECT_FILE_EXTENSION);
}

/**
 * 原子写入文件。
 *
 * 先写同目录下的临时文件再改名替换：改名是原子操作，
 * 因此不会出现「写到一半的工程文件」。任何失败都会清理临时文件，
 * 原文件保持不变。
 */
export async function writeFileAtomic(targetPath: string, content: string): Promise<void> {
  const directory = path.dirname(targetPath);
  await fs.mkdir(directory, { recursive: true });
  const tempPath = path.join(
    directory,
    '.' + path.basename(targetPath) + '.' + process.pid + '.' + Date.now() + '.tmp',
  );
  try {
    await fs.writeFile(tempPath, content, 'utf8');
    await fs.rename(tempPath, targetPath);
  } catch (error) {
    await fs.rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

function isRecentEntry(value: unknown): value is RecentProjectEntry {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry['path'] === 'string' &&
    typeof entry['name'] === 'string' &&
    typeof entry['openedAt'] === 'string'
  );
}

/** 读取最近工程列表；文件缺失或损坏时返回空列表，不影响启动。 */
export async function loadRecentProjects(): Promise<RecentProjectEntry[]> {
  try {
    const raw = await fs.readFile(recentProjectsPath(), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter(isRecentEntry).slice(0, MAX_RECENT_PROJECTS);
  } catch {
    return [];
  }
}

/** 写入最近工程列表（去重后按最近打开时间排序）。 */
export async function saveRecentProjects(
  entries: RecentProjectEntry[],
): Promise<RecentProjectEntry[]> {
  const unique = new Map<string, RecentProjectEntry>();
  for (const entry of entries) {
    if (!isRecentEntry(entry)) {
      continue;
    }
    const existing = unique.get(entry.path);
    if (!existing || existing.openedAt < entry.openedAt) {
      unique.set(entry.path, entry);
    }
  }
  const sorted = [...unique.values()]
    .sort((left, right) => (left.openedAt < right.openedAt ? 1 : -1))
    .slice(0, MAX_RECENT_PROJECTS);
  await writeFileAtomic(recentProjectsPath(), JSON.stringify(sorted, null, 2));
  return sorted;
}

/** 把一条工程记录加入最近列表。 */
export async function addRecentProject(entry: RecentProjectEntry): Promise<RecentProjectEntry[]> {
  const current = await loadRecentProjects();
  return saveRecentProjects([entry, ...current]);
}

/** 清空最近工程列表。 */
export async function clearRecentProjects(): Promise<RecentProjectEntry[]> {
  await saveRecentProjects([]);
  return [];
}

/** 读取自动保存索引。 */
export async function loadAutosaveIndex(): Promise<AutosaveEntry[]> {
  try {
    const raw = await fs.readFile(autosaveIndexPath(), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is AutosaveEntry => {
      if (typeof item !== 'object' || item === null) {
        return false;
      }
      const entry = item as Record<string, unknown>;
      return typeof entry['projectId'] === 'string' && typeof entry['savedAt'] === 'string';
    });
  } catch {
    return [];
  }
}

/**
 * 写入自动保存副本。
 *
 * 副本保存在用户数据目录，与用户手动保存的工程文件完全分离，
 * 因此自动保存永远不会覆盖手动保存的结果。
 */
export async function writeAutosave(
  content: string,
  meta: AutosaveMeta,
): Promise<AutosaveReadResult> {
  const slotPath = autosaveSlotPath(meta.projectId);
  await writeFileAtomic(slotPath, content);
  const savedAt = new Date().toISOString();
  const index = await loadAutosaveIndex();
  const next = index.filter((entry) => entry.projectId !== meta.projectId);
  next.push({ ...meta, savedAt });
  await writeFileAtomic(autosaveIndexPath(), JSON.stringify(next, null, 2));
  return { ok: true, available: true, savedAt };
}

/**
 * 查找可恢复的自动保存内容。
 *
 * 只有当自动保存比用户手动保存的文件更新时才需要恢复；
 * 若手动保存的文件更新，说明改动已经落盘，无需打扰用户。
 */
export async function readAutosave(): Promise<AutosaveReadResult> {
  const index = await loadAutosaveIndex();
  if (index.length === 0) {
    return { ok: true, available: false };
  }
  const latest = index.reduce((left, right) => (left.savedAt >= right.savedAt ? left : right));
  let content: string;
  try {
    content = await fs.readFile(autosaveSlotPath(latest.projectId), 'utf8');
  } catch {
    return { ok: true, available: false };
  }
  if (latest.filePath) {
    try {
      const stat = await fs.stat(latest.filePath);
      if (stat.mtimeMs >= new Date(latest.savedAt).getTime()) {
        return { ok: true, available: false };
      }
    } catch {
      // 手动保存的文件已被删除或移动，自动保存副本仍然有价值。
    }
  }
  return {
    ok: true,
    available: true,
    content,
    savedAt: latest.savedAt,
    meta: {
      projectId: latest.projectId,
      projectName: latest.projectName,
      filePath: latest.filePath,
    },
  };
}

/** 删除某个工程的自动保存副本。 */
export async function clearAutosave(projectId: string): Promise<void> {
  const index = await loadAutosaveIndex();
  const remaining = index.filter((entry) => entry.projectId !== projectId);
  await writeFileAtomic(autosaveIndexPath(), JSON.stringify(remaining, null, 2));
  await fs.rm(autosaveSlotPath(projectId), { force: true }).catch(() => undefined);
}

/** 弹出「打开工程」对话框。 */
export async function showOpenProjectDialog(
  win: BrowserWindow | null,
): Promise<{ canceled: boolean; filePath: string | null }> {
  const options = {
    title: '打开工程',
    buttonLabel: '打开',
    properties: ['openFile'] as const,
    filters: [
      { name: 'EasyModel 3D 工程', extensions: ['em3d'] },
      { name: '所有文件', extensions: ['*'] },
    ],
  };
  const result = win
    ? await dialog.showOpenDialog(win, { ...options, properties: ['openFile'] })
    : await dialog.showOpenDialog({ ...options, properties: ['openFile'] });
  return { canceled: result.canceled, filePath: result.filePaths[0] ?? null };
}

/** 弹出「保存工程」对话框，并保证扩展名正确。 */
export async function showSaveProjectDialog(
  win: BrowserWindow | null,
  defaultName: string,
): Promise<{ canceled: boolean; filePath: string | null }> {
  const safeName = defaultName.replace(/[\\/:*?"<>|]/g, '_').trim() || '未命名工程.em3d';
  const defaultPath = path.join(app.getPath('documents'), safeName);
  const options = {
    title: '保存工程',
    buttonLabel: '保存',
    defaultPath,
    filters: [{ name: 'EasyModel 3D 工程', extensions: ['em3d'] }],
  };
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) {
    return { canceled: true, filePath: null };
  }
  const filePath = result.filePath.toLowerCase().endsWith(PROJECT_FILE_EXTENSION)
    ? result.filePath
    : result.filePath + PROJECT_FILE_EXTENSION;
  return { canceled: false, filePath };
}

/** 弹出未保存更改确认框。 */
export async function confirmUnsavedChanges(
  win: BrowserWindow | null,
  projectName: string,
): Promise<UnsavedDecision> {
  const options = {
    type: 'warning' as const,
    title: '未保存的更改',
    message: `工程「${projectName}」有未保存的更改。`,
    detail: '是否在继续前保存？',
    buttons: ['保存', '不保存', '取消'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  };
  const result = win
    ? await dialog.showMessageBox(win, options)
    : await dialog.showMessageBox(options);
  const decisions: UnsavedDecision[] = ['save', 'discard', 'cancel'];
  return decisions[result.response] ?? 'cancel';
}

/** 读取工程文件文本（读取前检查体积，防止超大文件拖垮进程）。 */
export async function readProjectFile(filePath: string): Promise<FileReadResult> {
  try {
    const stat = await fs.stat(filePath);
    if (isProjectFileTooLarge(stat.size)) {
      return { ok: false, error: projectFileTooLargeError(stat.size) };
    }
    const content = await fs.readFile(filePath, 'utf8');
    return { ok: true, content };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') {
      return { ok: false, error: `文件不存在：${filePath}` };
    }
    if (code === 'EACCES') {
      return { ok: false, error: `没有读取权限：${filePath}` };
    }
    if (code === 'EISDIR') {
      return { ok: false, error: `这是一个目录，不是工程文件：${filePath}` };
    }
    return {
      ok: false,
      error: `读取失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** 写入工程文件（原子替换）。 */
export async function writeProjectFile(
  filePath: string,
  content: string,
): Promise<FileWriteResult> {
  try {
    await writeFileAtomic(filePath, content);
    return { ok: true };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'EACCES' || code === 'EPERM') {
      return { ok: false, error: `没有写入权限：${filePath}（文件可能已被其他程序占用）` };
    }
    return {
      ok: false,
      error: `保存失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
