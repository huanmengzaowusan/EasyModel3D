/**
 * Gmsh 网格生成的 IPC 处理器（主进程侧，阶段 9）。
 *
 * 职责：
 * - 定位 gmsh.exe（显式路径 → PATH → 常见安装目录），并读取版本号；
 * - 接收渲染进程生成的 STEP 文本，写入临时目录后以子进程方式调用 gmsh CLI；
 * - 设置超时保护（默认 120s，超时终止进程），收集 stdout / stderr 与退出码；
 * - 读取生成的 MSH 2.2 文本返回渲染进程，临时文件尽力清理。
 *
 * 许可说明：Gmsh 为 GPL 软件，本应用以独立子进程方式调用（聚合使用），
 * 不捆绑、不再分发 gmsh 二进制，详见 docs/decisions/ADR-0011。
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app, ipcMain } from 'electron';
import { IPC_CHANNELS } from './channels';
import { writeFileAtomic } from './projectFile';

/** 默认网格化超时（毫秒）。 */
export const DEFAULT_MESHING_TIMEOUT_MS = 120_000;

/** 版本探测超时（毫秒）。 */
const VERSION_TIMEOUT_MS = 10_000;

/** gmsh 可执行文件名。 */
const GMSH_EXECUTABLE = process.platform === 'win32' ? 'gmsh.exe' : 'gmsh';

/** gmsh 检测结果。 */
export interface GmshCheckResult {
  ok: boolean;
  available: boolean;
  /** 解析到的可执行文件绝对路径。 */
  resolvedPath?: string;
  /** gmsh 版本号（例如 4.13.1）。 */
  version?: string;
  /** 未安装时给用户的安装指引。 */
  guidance?: string;
  error?: string;
}

/** 网格生成请求（来自渲染进程）。 */
export interface MeshGenerationRequest {
  /** STEP 文本（由渲染进程几何内核导出）。 */
  stepText: string;
  /** 目标单元尺寸（mm），必须大于 0。 */
  elementSize: number;
  /** 超时（毫秒），可选，默认 120s。 */
  timeoutMs?: number;
  /** 显式指定的 gmsh 路径，可选。 */
  gmshPath?: string;
}

/** 网格生成结果。 */
export interface MeshGenerationResult {
  ok: boolean;
  /** MSH 2.2 ASCII 文本。 */
  mshText?: string;
  /** gmsh 版本，写入网格对象的 generator 字段以追溯来源。 */
  gmshVersion?: string;
  /** 命令日志（stdout + stderr），失败时用于排查。 */
  log?: string;
  error?: string;
}

/** 从 PATH 与常见安装目录收集 gmsh 候选路径。 */
function collectGmshCandidates(explicitPath?: string): string[] {
  const candidates: string[] = [];
  if (explicitPath && explicitPath.trim() !== '') {
    candidates.push(explicitPath.trim());
  }
  const pathDirs = (process.env.PATH ?? '').split(path.delimiter).filter((dir) => dir !== '');
  for (const dir of pathDirs) {
    candidates.push(path.join(dir, GMSH_EXECUTABLE));
  }
  const programDirs = [
    process.env['ProgramFiles'],
    process.env['ProgramFiles(x86)'],
    process.env['LOCALAPPDATA'],
  ].filter((dir): dir is string => typeof dir === 'string' && dir !== '');
  for (const root of programDirs) {
    // gmsh 官方压缩包解压后的固定结构：gmsh/bin/gmsh.exe。
    candidates.push(path.join(root, 'gmsh', 'bin', GMSH_EXECUTABLE));
  }
  return candidates;
}

/** 枚举 gmsh 安装根目录下的版本子目录，返回其中的 gmsh 路径。 */
async function collectVersionedGmshPaths(): Promise<string[]> {
  const found: string[] = [];
  const roots = [
    process.env['ProgramFiles'],
    process.env['ProgramFiles(x86)'],
    process.env['LOCALAPPDATA'],
  ].filter((dir): dir is string => typeof dir === 'string' && dir !== '');
  for (const root of roots) {
    const gmshRoot = path.join(root, 'gmsh');
    try {
      if (!existsSync(gmshRoot)) {
        continue;
      }
      const entries = await fs.readdir(gmshRoot);
      for (const entry of entries) {
        const candidate = path.join(gmshRoot, entry, 'bin', GMSH_EXECUTABLE);
        found.push(candidate);
      }
    } catch {
      /* 读取失败时忽略该根目录 */
    }
  }
  return found;
}

/** 判断候选路径是否可执行（存在且是文件）。 */
async function isExecutable(candidate: string): Promise<boolean> {
  try {
    const stat = await fs.stat(candidate);
    return stat.isFile();
  } catch {
    return false;
  }
}

/** 运行一个短命令并收集输出（用于版本探测）。 */
function runShortCommand(
  commandPath: string,
  args: string[],
  timeoutMs: number,
): Promise<{ code: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    let child: ChildProcess | undefined;
    try {
      child = spawn(commandPath, args, { windowsHide: true });
    } catch (error) {
      resolve({ code: null, stdout: '', stderr: String(error), timedOut: false });
      return;
    }
    const timer = setTimeout(() => {
      timedOut = true;
      child?.kill();
    }, timeoutMs);
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += String(chunk);
    });
    child.on('error', () => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr, timedOut });
    });
    child.on('close', (code) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

/** 读取 gmsh 版本号（第一条非空输出行）。 */
async function readGmshVersion(gmshPath: string): Promise<string | undefined> {
  const result = await runShortCommand(gmshPath, ['--version'], VERSION_TIMEOUT_MS);
  const firstLine = result.stdout.split(/\r\n|\r|\n/).find((line) => line.trim() !== '');
  return firstLine ? firstLine.trim() : undefined;
}

/** 检测 gmsh 是否可用，返回可执行路径与版本。 */
export async function checkGmsh(explicitPath?: string): Promise<GmshCheckResult> {
  const guidance =
    '未检测到 Gmsh。请从 https://gmsh.info 下载 Windows 版并解压，' +
    '或使用 winget install Gmsh.Gmsh 安装；' +
    '安装后把 gmsh.exe 所在目录加入 PATH，或在分析设置中手动指定 gmsh.exe 路径。';
  try {
    const versioned = await collectVersionedGmshPaths();
    const candidates = [...collectGmshCandidates(explicitPath), ...versioned];
    for (const candidate of candidates) {
      if (!(await isExecutable(candidate))) {
        continue;
      }
      const version = await readGmshVersion(candidate);
      if (version === undefined) {
        // 存在但无法运行（例如架构不符），记录后继续尝试下一个候选。
        continue;
      }
      return { ok: true, available: true, resolvedPath: candidate, version };
    }
    return { ok: true, available: false, guidance };
  } catch (error) {
    return {
      ok: false,
      available: false,
      error: `检测 Gmsh 失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/** 清理临时目录（尽力而为）。 */
async function cleanupTempDir(dir: string): Promise<void> {
  try {
    await fs.rm(dir, { recursive: true, force: true });
  } catch {
    /* 清理失败不影响主流程 */
  }
}

/** 生成网格：写临时 STEP → 运行 gmsh → 读回 MSH 文本。 */
export async function generateMesh(request: MeshGenerationRequest): Promise<MeshGenerationResult> {
  const { stepText, elementSize } = request;
  if (typeof stepText !== 'string' || stepText.trim() === '') {
    return { ok: false, error: 'STEP 内容为空，无法生成网格' };
  }
  if (typeof elementSize !== 'number' || !Number.isFinite(elementSize) || elementSize <= 0) {
    return { ok: false, error: `单元尺寸必须是大于 0 的数字（mm），当前为 ${String(elementSize)}` };
  }
  const timeoutMs =
    typeof request.timeoutMs === 'number' &&
    Number.isFinite(request.timeoutMs) &&
    request.timeoutMs > 0
      ? request.timeoutMs
      : DEFAULT_MESHING_TIMEOUT_MS;

  const check = await checkGmsh(request.gmshPath);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }
  if (!check.available || !check.resolvedPath) {
    return { ok: false, error: check.guidance ?? '未检测到 Gmsh' };
  }
  const gmshPath = check.resolvedPath;

  const workDir = path.join(
    app.getPath('temp'),
    'em3d-meshing',
    `${Date.now()}-${randomUUID().slice(0, 8)}`,
  );
  const stepPath = path.join(workDir, 'model.step');
  const mshPath = path.join(workDir, 'mesh.msh');

  try {
    await fs.mkdir(workDir, { recursive: true });
    await writeFileAtomic(stepPath, stepText);
  } catch (error) {
    await cleanupTempDir(workDir);
    return {
      ok: false,
      error: `写入临时几何文件失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }

  const args = [
    stepPath,
    '-3',
    '-o',
    mshPath,
    '-format',
    'msh22',
    '-clmax',
    String(elementSize),
    '-setnumber',
    'Mesh.SaveAll',
    '1',
    '-v',
    '2',
  ];

  let stdout = '';
  let stderr = '';
  let timedOut = false;
  let exitCode: number | null;
  try {
    const run = await new Promise<{
      code: number | null;
      timedOut: boolean;
      stdout: string;
      stderr: string;
    }>((resolve) => {
      let child: ChildProcess | undefined;
      try {
        child = spawn(gmshPath, args, { windowsHide: true });
      } catch (error) {
        resolve({ code: null, timedOut: false, stdout: '', stderr: String(error) });
        return;
      }
      const timer = setTimeout(() => {
        timedOut = true;
        child?.kill();
      }, timeoutMs);
      child.stdout?.on('data', (chunk: Buffer) => {
        stdout += String(chunk);
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += String(chunk);
      });
      child.on('error', (error: Error) => {
        clearTimeout(timer);
        resolve({ code: null, timedOut, stdout, stderr: `${stderr}\n${String(error)}` });
      });
      child.on('close', (code: number | null) => {
        clearTimeout(timer);
        resolve({ code, timedOut, stdout, stderr });
      });
    });
    stdout = run.stdout;
    stderr = run.stderr;
    timedOut = run.timedOut;
    exitCode = run.code;
  } finally {
    // 临时文件在读取返回前不清理；成功读取后统一清理。
  }

  const log = [stdout.trim(), stderr.trim()].filter((part) => part !== '').join('\n');

  if (timedOut) {
    await cleanupTempDir(workDir);
    return {
      ok: false,
      error: `网格化超时（${Math.round(timeoutMs / 1000)}s），已终止 gmsh 进程。建议增大单元尺寸后重试`,
      log,
    };
  }
  if (exitCode !== 0) {
    await cleanupTempDir(workDir);
    return {
      ok: false,
      error: `gmsh 退出码为 ${exitCode}，网格化失败`,
      log: log || 'gmsh 没有输出日志',
    };
  }

  try {
    const mshText = await fs.readFile(mshPath, 'utf8');
    await cleanupTempDir(workDir);
    return { ok: true, mshText, gmshVersion: check.version };
  } catch (error) {
    await cleanupTempDir(workDir);
    return {
      ok: false,
      error: `读取网格文件失败：${error instanceof Error ? error.message : String(error)}`,
      log,
    };
  }
}

/** 注册仿真前处理相关的 IPC 处理器。 */
export function registerSimulationIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.simCheckGmsh, async (_event, explicitPath: unknown) => {
    const pathInput = typeof explicitPath === 'string' ? explicitPath : undefined;
    return checkGmsh(pathInput);
  });

  ipcMain.handle(IPC_CHANNELS.simGenerateMesh, async (_event, request: unknown) => {
    if (
      typeof request !== 'object' ||
      request === null ||
      typeof (request as MeshGenerationRequest).stepText !== 'string'
    ) {
      return { ok: false, error: '网格生成请求无效' } satisfies MeshGenerationResult;
    }
    return generateMesh(request as MeshGenerationRequest);
  });
}
