import { describe, expect, it } from 'vitest';
import { cantileverTheory, relativeError } from '../../src/core/simulation/cantileverTheory';

describe('cantileverTheory', () => {
  it('矩形截面悬臂梁解析解与手算一致', () => {
    const result = cantileverTheory({
      force: 1000,
      length: 100,
      width: 10,
      height: 10,
      youngModulus: 210000,
    });
    expect(result).not.toBeNull();
    if (!result) return;
    expect(result.secondMoment).toBeCloseTo((10 * 10 ** 3) / 12, 6);
    expect(result.tipDeflection).toBeCloseTo(1.9047619, 5);
    expect(result.maxBendingStress).toBeCloseTo(600, 6);
  });

  it('非法参数不产生基准值', () => {
    expect(
      cantileverTheory({ force: 0, length: 100, width: 10, height: 10, youngModulus: 210000 }),
    ).toBeNull();
    expect(
      cantileverTheory({ force: 100, length: -1, width: 10, height: 10, youngModulus: 210000 }),
    ).toBeNull();
  });

  it('相对误差按解析解归一化', () => {
    expect(relativeError(11, 10)).toBeCloseTo(0.1, 9);
    expect(relativeError(9, 10)).toBeCloseTo(0.1, 9);
    expect(relativeError(1, 0)).toBe(Number.POSITIVE_INFINITY);
  });
});
