import { describe, expect, it } from 'vitest';
import {
  MAX_SCALE,
  MIN_SCALE,
  clampTransform,
  updateObjectTransformCommand,
} from '../../src/core/modeling/updateTransformCommand';
import type { PrimitiveModelObject } from '../../src/core/types/document';

function box(): PrimitiveModelObject {
  return {
    id: 'body-1',
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: { position: [10, 20, 30], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

describe('变换更新命令', () => {
  it('只覆盖传入的字段，其余保持原值', () => {
    const result = updateObjectTransformCommand(box(), { position: [1, 2, 3] });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.transform.position).toEqual([1, 2, 3]);
    expect(result.transform.rotation).toEqual([0, 0, 0]);
    expect(result.transform.scale).toEqual([1, 1, 1]);
  });

  it('缩放为 0 时被拒绝，避免几何体退化', () => {
    const result = updateObjectTransformCommand(box(), { scale: [1, 0, 1] });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.errors[0]).toContain('缩放');
  });

  it('非有限数值被拒绝', () => {
    const result = updateObjectTransformCommand(box(), {
      position: [Number.POSITIVE_INFINITY, 0, 0],
    });

    expect(result.ok).toBe(false);
  });

  it('超出位置上限的数值被拒绝', () => {
    const result = updateObjectTransformCommand(box(), { position: [1e9, 0, 0] });

    expect(result.ok).toBe(false);
  });

  it('夹取函数把 0 缩放收敛到下限，把超大位移收敛到上限', () => {
    const clamped = clampTransform({ scale: [0, -0, 1e9], position: [1e9, 0, 0] });

    expect(Math.abs(clamped.scale?.[0] ?? 0)).toBeCloseTo(MIN_SCALE);
    expect(Math.abs(clamped.scale?.[2] ?? 0)).toBeCloseTo(MAX_SCALE);
    expect(clamped.position?.[0]).toBeLessThan(1e9);
  });

  it('夹取后的数值能够通过校验', () => {
    const clamped = clampTransform({ scale: [0, 0, 0] });
    const result = updateObjectTransformCommand(box(), { scale: clamped.scale });

    expect(result.ok).toBe(true);
  });
});
