/**
 * 求解失败错误码归类的单元测试（1.0.1 错误处理规范）。
 *
 * 覆盖：取消优先于超时、超时优先于退出码、异常终止与常规失败。
 */

import { describe, expect, it } from 'vitest';
import { classifySolverFailure } from '../../electron/ipc/solverErrors';

describe('classifySolverFailure', () => {
  it('用户取消优先于一切其他原因', () => {
    const result = classifySolverFailure({ timedOut: true, wasCancelled: true, exitCode: null });
    expect(result.code).toBe('SOLVER_CANCELLED');
    expect(result.message).toBe('求解已取消');
  });

  it('超时归类为 SOLVER_TIMEOUT', () => {
    const result = classifySolverFailure({ timedOut: true, wasCancelled: false, exitCode: null });
    expect(result.code).toBe('SOLVER_TIMEOUT');
    expect(result.message).toContain('超时');
  });

  it('退出码为 null（未捕获终止）归类为 SOLVER_FAILED', () => {
    const result = classifySolverFailure({ timedOut: false, wasCancelled: false, exitCode: null });
    expect(result.code).toBe('SOLVER_FAILED');
    expect(result.message).toContain('异常终止');
  });

  it('非零退出码归类为 SOLVER_FAILED 并带上退出码', () => {
    const result = classifySolverFailure({ timedOut: false, wasCancelled: false, exitCode: 201 });
    expect(result.code).toBe('SOLVER_FAILED');
    expect(result.message).toContain('201');
  });

  it('成功状态不应被归类（防御：仍返回 FAILED 而非崩溃）', () => {
    const result = classifySolverFailure({ timedOut: false, wasCancelled: false, exitCode: 0 });
    expect(result.code).toBe('SOLVER_FAILED');
  });
});
