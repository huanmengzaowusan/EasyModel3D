/**
 * 工程文件体积防护的单元测试（1.0.1 安全加固）。
 *
 * 覆盖：上限边界、非有限数值拒绝、错误信息可读性。
 */

import { describe, expect, it } from 'vitest';
import {
  MAX_PROJECT_FILE_BYTES,
  isProjectFileTooLarge,
  projectFileTooLargeError,
} from '../../electron/ipc/fileLimits';

describe('isProjectFileTooLarge', () => {
  it('上限内的体积不超限（0 字节与恰好等于上限）', () => {
    expect(isProjectFileTooLarge(0)).toBe(false);
    expect(isProjectFileTooLarge(MAX_PROJECT_FILE_BYTES)).toBe(false);
    expect(isProjectFileTooLarge(1024)).toBe(false);
  });

  it('超过上限即拒绝（含 1 字节边界）', () => {
    expect(isProjectFileTooLarge(MAX_PROJECT_FILE_BYTES + 1)).toBe(true);
    expect(isProjectFileTooLarge(MAX_PROJECT_FILE_BYTES * 2)).toBe(true);
  });

  it('非有限数值一律视为超限', () => {
    expect(isProjectFileTooLarge(Number.NaN)).toBe(true);
    expect(isProjectFileTooLarge(Number.POSITIVE_INFINITY)).toBe(true);
    expect(isProjectFileTooLarge(Number.NEGATIVE_INFINITY)).toBe(true);
  });
});

describe('projectFileTooLargeError', () => {
  it('错误信息包含上限与实际体积（MB）', () => {
    const message = projectFileTooLargeError(MAX_PROJECT_FILE_BYTES * 2);
    expect(message).toContain('512 MB');
    expect(message).toContain('256 MB');
    expect(message).toContain('已拒绝读取');
  });

  it('非有限体积给出未知实际体积，不抛异常', () => {
    const message = projectFileTooLargeError(Number.NaN);
    expect(message).toContain('未知');
    expect(message).toContain('256 MB');
  });
});
