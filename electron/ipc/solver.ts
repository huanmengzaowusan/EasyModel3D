/**
 * CalculiX 求解器适配器（主进程侧，阶段 10）。
 *
 * 职责：
 * - 定位 ccx.exe（显式路径 → PATH → 常见安装目录）并读取版本；
 * - 把渲染进程生成的 .inp 文本写入临时目录，以子进程方式真实运行求解器；
 * - 支持任务取消、超时终止、退出码检查，完整收集 stdout / stderr；
 * - 读取真实结果文件（job.frd / job.dat）返回渲染进程解析，临时文件默认清理。
 *
 * 许可说明：CalculiX 为 GPL 软件，本应用仅以独立子进程调用（聚合使用），
 * 不捆绑、不再分发求解器二进制，详见 docs/decisions/ADR-0012。
 */

import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { app, ipcMain } from 'electron';
import { IPC_CHANNELS } from './channels';
import { writeFileAtomic } from './projectFile';
import { classifySolverFailure, type SolverFailureCode } from './solverErrors';

/** 默认求解超时（毫秒）。 */
export const DEFAULT_SOLVE_TIMEOUT_MS = 300_000;

/** 版本探测超时（毫秒）。 */
const VERSION_TIMEOUT_MS = 10_000;

/** 最大输入文件体积（字节），防止异常文本撑爆工作目录。 */
const MAX_INPUT_BYTES = 64 * 1024 * 1024;

/** ccx 常见可执行文件名（官方 Windows 包提供 ccx_static / ccx_dynamic）。 */
const CCX_EXECUTABLES =
  process.platform === 'win32' ? ['ccx.exe', 'ccx_static.exe', 'ccx_dynamic.exe'] : ['ccx'];

/** 正在运行的求解任务：jobId → 子进程。 */
const activeJobs = new Map<string, ChildProcess>();

/** 已被用户取消的任务 ID：进程结束后据此归类为 SOLVER_CANCELLED。 */
const cancelledJobIds = new Set<string>();

/** CalculiX 检测结果。 */
export interface CalculixCheckResult {
  ok: boolean;
  available: boolean;
  resolvedPath?: string;
  version?: string;
  guidance?: string;
  error?: string;
}

/** 求解请求（来自渲染进程）。 */
export interface SolverRunRequest {
  jobId: string;
  jobName: string;
  inpText: string;
  timeoutMs?: number;
  ccxPath?: string;
  keepFiles?: boolean;
}

/** 求解结果。 */
export interface SolverRunResult {
  ok: boolean;
  /** 失败归类（求解器相关错误），成功时不存在。 */
  errorCode?: SolverFailureCode;
  solverVersion?: string;
  log?: string;
  datText?: string;
  frdText?: string;
  workDir?: string;
  error?: string;
}

/** 收集 ccx 候选路径。 */
function collectCcxCandidates(explicitPath?: string): string[] {
  const candidates: string[] = [];
  if (explicitPath !== undefined && explicitPath.trim() !== '') {
    candidates.push(explicitPath.trim());
  }
  for (const dir of (process.env.PATH ?? '')
    .split(path.delimiter)
    .filter((entry) => entry !== '')) {
    for (const executable of CCX_EXECUTABLES) {
      candidates.push(path.join(dir, executable));
    }
  }
  const roots = [
    process.env['ProgramFiles'],
    process.env['ProgramFiles(x86)'],
    process.env['LOCALAPPDATA'],
  ].filter((dir): dir is string => typeof dir === 'string' && dir !== '');
  for (const root of roots) {
    for (const executable of CCX_EXECUTABLES) {
      candidates.push(path.join(root, 'CalculiX', 'ccx', 'bin', executable));
      candidates.push(path.join(root, 'CalculiX', executable));
      candidates.push(path.join(root, 'ccx', 'bin', executable));
    }
  }
  return candidates;
}

/** 运行短命令并收集输出（用于版本探测）。 */
function runShortCommand(
  commandPath: string,
  args: string[],
  timeoutMs: number,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let child: ChildProcess | undefined;
    try {
      child = spawn(commandPath, args, { windowsHide: true });
    } catch (error) {
      resolve({ code: null, stdout: '', stderr: String(error) });
      return;
    }
    const timer = setTimeout(() => child?.kill(), timeoutMs);
    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += String(chunk);
    });
    child.on('error', (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr: `${stderr}\n${String(error)}` });
    });
    child.on('close', (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });
}

/** 从版本探测输出中提取版本字符串。 */
function extractVersion(text: string): string | undefined {
  return text.match(/\b\d+\.\d+(?:\.\d+)?\b/)?.[0];
}

/** 检测 CalculiX 是否可用。版本打印失败不否决可执行文件本身。 */
export async function checkCalculix(explicitPath?: string): Promise<CalculixCheckResult> {
  const guidance =
    '未检测到 CalculiX。请从 http://www.calculix.de 或 https://github.com/calculix/ccx ' +
    '获取 Windows 版 ccx.exe，将其所在目录加入 PATH，或在分析设置中手动指定 ccx.exe 路径。';
  try {
    for (const candidate of collectCcxCandidates(explicitPath)) {
      if (!existsSync(candidate)) {
        continue;
      }
      const stat = await fs.stat(candidate);
      if (!stat.isFile()) {
        continue;
      }
      const probe = await runShortCommand(candidate, ['-v'], VERSION_TIMEOUT_MS);
      const version = extractVersion(`${probe.stdout}\n${probe.stderr}`);
      if (probe.code === 0 || version !== undefined || probe.stdout.trim() !== '') {
        return { ok: true, available: true, resolvedPath: candidate, version };
      }
    }
    return { ok: true, available: false, guidance };
  } catch (error) {
    return {
      ok: false,
      available: false,
      error: `检测 CalculiX 失败：${error instanceof Error ? error.message : String(error)}`,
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

/** 取消正在运行的求解任务。 */
export function cancelSolverJob(jobId: string): boolean {
  const child = activeJobs.get(jobId);
  if (!child) {
    return false;
  }
  cancelledJobIds.add(jobId);
  child.kill();
  activeJobs.delete(jobId);
  return true;
}

/** 真实运行 CalculiX：写输入 → 启动进程 → 收集日志 → 读取结果文件。 */
export async function runSolver(request: SolverRunRequest): Promise<SolverRunResult> {
  if (typeof request.jobId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(request.jobId)) {
    return { ok: false, error: '求解任务 ID 非法' };
  }
  if (typeof request.jobName !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(request.jobName)) {
    return { ok: false, error: '求解文件名非法，只允许字母、数字、下划线与连字符' };
  }
  if (typeof request.inpText !== 'string' || request.inpText.trim() === '') {
    return { ok: false, error: '求解输入文件为空' };
  }
  if (Buffer.byteLength(request.inpText, 'utf8') > MAX_INPUT_BYTES) {
    return { ok: false, error: '求解输入文件超过 64 MB，已拒绝' };
  }

  const timeoutMs =
    typeof request.timeoutMs === 'number' &&
    Number.isFinite(request.timeoutMs) &&
    request.timeoutMs > 0
      ? request.timeoutMs
      : DEFAULT_SOLVE_TIMEOUT_MS;

  const check = await checkCalculix(request.ccxPath);
  if (!check.ok) {
    return { ok: false, errorCode: 'SOLVER_FAILED', error: check.error };
  }
  if (!check.available || check.resolvedPath === undefined) {
    return {
      ok: false,
      errorCode: 'SOLVER_NOT_FOUND',
      error: check.guidance ?? '未检测到 CalculiX',
    };
  }

  const workDir = path.join(
    app.getPath('temp'),
    'em3d-solver',
    `${Date.now()}-${randomUUID().slice(0, 8)}`,
  );
  const inpPath = path.join(workDir, `${request.jobName}.inp`);
  try {
    await fs.mkdir(workDir, { recursive: true });
    await writeFileAtomic(inpPath, request.inpText);
  } catch (error) {
    await cleanupTempDir(workDir);
    return {
      ok: false,
      error: `写入求解输入文件失败：${error instanceof Error ? error.message : String(error)}`,
    };
  }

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
        child = spawn(check.resolvedPath as string, [request.jobName], {
          cwd: workDir,
          windowsHide: true,
        });
      } catch (error) {
        resolve({ code: null, timedOut: false, stdout: '', stderr: String(error) });
        return;
      }
      activeJobs.set(request.jobId, child);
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
        activeJobs.delete(request.jobId);
        resolve({ code: null, timedOut, stdout, stderr: `${stderr}\n${String(error)}` });
      });
      child.on('close', (code: number | null) => {
        clearTimeout(timer);
        activeJobs.delete(request.jobId);
        resolve({ code, timedOut, stdout, stderr });
      });
    });
    stdout = run.stdout;
    stderr = run.stderr;
    timedOut = run.timedOut;
    exitCode = run.code;
  } finally {
    activeJobs.delete(request.jobId);
  }

  const log = [stdout.trim(), stderr.trim()].filter((part) => part !== '').join('\n');
  // 统一归类失败原因：取消 > 超时 > 退出码异常。
  const wasCancelled = cancelledJobIds.has(request.jobId);
  cancelledJobIds.delete(request.jobId);
  const failure = classifySolverFailure({ timedOut, wasCancelled, exitCode });
  if (failure.code === 'SOLVER_CANCELLED' || failure.code === 'SOLVER_TIMEOUT') {
    if (request.keepFiles !== true) await cleanupTempDir(workDir);
    return {
      ok: false,
      errorCode: failure.code,
      log,
      error:
        failure.code === 'SOLVER_TIMEOUT'
          ? `${failure.message}（${Math.round(timeoutMs / 1000)}s）。输入文件：${
              request.keepFiles === true ? workDir : '（已清理）'
            }`
          : failure.message,
      ...(request.keepFiles === true ? { workDir } : {}),
    };
  }
  if (exitCode !== 0 || exitCode === null) {
    if (request.keepFiles !== true) await cleanupTempDir(workDir);
    return {
      ok: false,
      errorCode: failure.code,
      log: log || 'CalculiX 没有输出日志',
      error: failure.message,
      ...(request.keepFiles === true ? { workDir } : {}),
    };
  }

  try {
    const frdPath = path.join(workDir, `${request.jobName}.frd`);
    const datPath = path.join(workDir, `${request.jobName}.dat`);
    const frdText = await fs.readFile(frdPath, 'utf8');
    const datText = existsSync(datPath) ? await fs.readFile(datPath, 'utf8') : undefined;
    if (frdText.trim() === '') {
      throw new Error('结果文件 job.frd 为空');
    }
    const result: SolverRunResult = {
      ok: true,
      solverVersion: check.version,
      log,
      frdText,
      ...(datText !== undefined ? { datText } : {}),
    };
    if (request.keepFiles === true) {
      result.workDir = workDir;
    } else {
      await cleanupTempDir(workDir);
    }
    return result;
  } catch (error) {
    if (request.keepFiles !== true) await cleanupTempDir(workDir);
    return {
      ok: false,
      errorCode: 'SOLVER_FAILED',
      log,
      error: `读取求解结果文件失败：${error instanceof Error ? error.message : String(error)}`,
      ...(request.keepFiles === true ? { workDir } : {}),
    };
  }
}

/** 注册求解器相关的 IPC 处理器。 */
export function registerSolverIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.simCheckCalculix, async (_event, explicitPath: unknown) => {
    return checkCalculix(typeof explicitPath === 'string' ? explicitPath : undefined);
  });

  ipcMain.handle(IPC_CHANNELS.simRunSolver, async (_event, request: unknown) => {
    if (typeof request !== 'object' || request === null) {
      return { ok: false, error: '求解请求无效' } satisfies SolverRunResult;
    }
    return runSolver(request as SolverRunRequest);
  });

  ipcMain.handle(IPC_CHANNELS.simCancelSolver, async (_event, jobId: unknown) => {
    return typeof jobId === 'string' ? cancelSolverJob(jobId) : false;
  });
}
