import { describe, expect, it } from 'vitest';
import {
  MAX_PRIMITIVE_SIZE,
  PRIMITIVE_TYPES,
  getPrimitiveSpec,
  listPrimitiveParameters,
  validatePrimitiveParameters,
} from '../../src/core/modeling/primitiveSpecs';

describe('基础几何体规格', () => {
  it('四种基础几何体都有完整规格', () => {
    expect(PRIMITIVE_TYPES).toEqual(['box', 'sphere', 'cylinder', 'cone']);
    for (const type of PRIMITIVE_TYPES) {
      const spec = getPrimitiveSpec(type);
      expect(spec.type).toBe(type);
      expect(spec.label.length).toBeGreaterThan(0);
      expect(spec.parameters.length).toBeGreaterThan(0);
      for (const parameter of spec.parameters) {
        expect(parameter.min).toBeGreaterThan(0);
        expect(parameter.max).toBeGreaterThan(parameter.min);
        expect(parameter.defaultValue).toBeGreaterThanOrEqual(parameter.min);
        expect(parameter.defaultValue).toBeLessThanOrEqual(parameter.max);
      }
    }
  });

  it('未提供参数时使用规格默认值', () => {
    const result = validatePrimitiveParameters('box');

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.parameters).toEqual({ width: 100, height: 50, depth: 30 });
  });

  it('提供合法参数时按输入值归一化', () => {
    const result = validatePrimitiveParameters('cylinder', { radius: 12, height: 40 });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.parameters).toEqual({ radius: 12, height: 40 });
  });

  it('忽略未知参数键', () => {
    const result = validatePrimitiveParameters('sphere', { radius: 20, unknown: 5 });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.parameters).toEqual({ radius: 20 });
  });

  it('非法参数返回明确错误而不是生成无效模型', () => {
    const cases: Array<[Record<string, unknown>, string]> = [
      [{ width: -1 }, '宽度'],
      [{ width: 0 }, '宽度'],
      [{ height: Number.NaN }, '高度'],
      [{ depth: Number.POSITIVE_INFINITY }, '深度'],
      [{ width: 'abc' }, '宽度'],
      [{ width: MAX_PRIMITIVE_SIZE + 1 }, '宽度'],
    ];

    for (const [input, label] of cases) {
      const result = validatePrimitiveParameters('box', input);
      expect(result.ok).toBe(false);
      if (result.ok) {
        continue;
      }
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors.join('；')).toContain(label);
    }
  });

  it('参数展示按规格顺序返回名称与数值', () => {
    const entries = listPrimitiveParameters('box', { width: 10, height: 20, depth: 30 });

    expect(entries.map((entry) => entry.label)).toEqual(['宽度', '高度', '深度']);
    expect(entries.map((entry) => entry.value)).toEqual([10, 20, 30]);
  });
});
