/**
 * 统一错误分类模块的单元测试（1.0.1 错误处理规范）。
 */

import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  AppError,
  describeError,
  isAppError,
  logAppError,
  type AppErrorCode,
} from '../../src/core/errors/appError';

describe('AppError', () => {
  it('携带错误码、阶段与诊断上下文', () => {
    const error = new AppError('SOLVER_TIMEOUT', 'solve', '求解超时', '300000ms');
    expect(error.code).toBe('SOLVER_TIMEOUT');
    expect(error.stage).toBe('solve');
    expect(error.detail).toBe('300000ms');
    expect(error.name).toBe('AppError');
  });

  it('isAppError 只识别 AppError 实例', () => {
    expect(isAppError(new AppError('VALIDATION_ERROR', 'test', 'x'))).toBe(true);
    expect(isAppError(new Error('普通错误'))).toBe(false);
    expect(isAppError('字符串')).toBe(false);
    expect(isAppError(null)).toBe(false);
  });

  it('错误码覆盖方案要求的全部 12 类', () => {
    const codes: AppErrorCode[] = [
      'VALIDATION_ERROR',
      'PROJECT_IO_ERROR',
      'PROJECT_FORMAT_ERROR',
      'KERNEL_NOT_READY',
      'KERNEL_OPERATION_FAILED',
      'MESH_GENERATION_FAILED',
      'SOLVER_NOT_FOUND',
      'SOLVER_FAILED',
      'SOLVER_TIMEOUT',
      'SOLVER_CANCELLED',
      'RESULT_PARSE_FAILED',
      'RESULT_STALE',
    ];
    for (const code of codes) {
      expect(new AppError(code, 'stage', 'msg').code).toBe(code);
    }
  });
});

describe('describeError', () => {
  it('Error 取 message，不包含堆栈', () => {
    const error = new Error('文件不存在');
    error.stack = 'STACK:should-not-leak';
    const message = describeError(error);
    expect(message).toBe('文件不存在');
    expect(message).not.toContain('STACK');
  });

  it('非 Error 值字符串化，空值回退到兜底文案', () => {
    expect(describeError('网络中断')).toBe('网络中断');
    expect(describeError(42)).toBe('42');
    expect(describeError(undefined, '操作失败')).toBe('操作失败');
    expect(describeError(new Error('   '))).toBe('操作失败，请查看日志了解详情');
  });
});

describe('logAppError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('输出阶段、错误码与上下文，AppError 优先取自身阶段', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    logAppError('simulation.solve', new AppError('SOLVER_TIMEOUT', 'solve', '超时'), {
      jobId: 'job-1',
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const line = String(errorSpy.mock.calls[0]?.[0]);
    expect(line).toContain('[simulation.solve]');
    expect(line).toContain('stage=solve');
    expect(line).toContain('code=SOLVER_TIMEOUT');
    expect(line).toContain('jobId=job-1');
  });

  it('未分类错误标记 UNCLASSIFIED，仍不抛异常', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => logAppError('project', new Error('磁盘满'))).not.toThrow();
    const line = String(errorSpy.mock.calls[0]?.[0]);
    expect(line).toContain('code=UNCLASSIFIED');
    expect(line).toContain('stage=project');
  });
});
