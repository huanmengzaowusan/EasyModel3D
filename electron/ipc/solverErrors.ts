/**
 * CalculiX 求解失败的错误码归类（主进程侧，1.0.1 错误处理规范）。
 *
 * 独立为纯函数模块（不依赖 Electron），便于单元测试。
 * 归类优先级：用户取消 > 超时 > 未检测到求解器 > 退出码异常。
 */

/** 求解失败的错误码（与渲染进程 AppErrorCode 的求解段保持一致）。 */
export type SolverFailureCode =
  | 'SOLVER_NOT_FOUND'
  | 'SOLVER_FAILED'
  | 'SOLVER_TIMEOUT'
  | 'SOLVER_CANCELLED';

/** 一次求解进程结束后的原始状态。 */
export interface SolverFailureInput {
  /** 是否因超时被主进程终止。 */
  timedOut: boolean;
  /** 是否由用户主动取消。 */
  wasCancelled: boolean;
  /** 子进程退出码（被信号终止或 spawn 失败时为 null）。 */
  exitCode: number | null;
}

/** 归类结果：错误码 + 面向用户的中文说明。 */
export interface SolverFailureClassification {
  code: SolverFailureCode;
  message: string;
}

/** 归类一次求解失败。调用方保证三个输入只命中一种失败原因时结果最准确。 */
export function classifySolverFailure(input: SolverFailureInput): SolverFailureClassification {
  if (input.wasCancelled) {
    return { code: 'SOLVER_CANCELLED', message: '求解已取消' };
  }
  if (input.timedOut) {
    return { code: 'SOLVER_TIMEOUT', message: '求解超时，已终止 CalculiX 进程' };
  }
  if (input.exitCode === null) {
    return { code: 'SOLVER_FAILED', message: 'CalculiX 进程异常终止（未返回退出码）' };
  }
  return { code: 'SOLVER_FAILED', message: `CalculiX 退出码为 ${input.exitCode}，求解失败` };
}
