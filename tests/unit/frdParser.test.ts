import { describe, expect, it } from 'vitest';
import { parseFrd } from '../../src/core/simulation/frdParser';

/** 按 FRD 固定列宽生成一行结果记录（仅用于解析器单元测试）。 */
function dataLine(id: number, values: number[]): string {
  return (
    ' -1' +
    String(id).padStart(10, ' ') +
    values.map((value) => value.toExponential(5).padStart(12, ' ')).join('')
  );
}

const fixedWidthFrd = [
  ' 1Ctest',
  ' 100CL1',
  ' -4  DISP 3 1',
  ' -5  D1 1 2 1 0',
  ' -5  D2 1 2 2 0',
  ' -5  D3 1 2 3 0',
  dataLine(1, [0, 0, 0]),
  dataLine(2, [3, 4, 0]),
  ' -3',
  ' -4  STRESS 6 1',
  ' -5  SXX 1 1 1 0',
  ' -5  SYY 1 1 2 0',
  ' -5  SZZ 1 1 3 0',
  ' -5  SXY 1 1 4 0',
  ' -5  SXZ 1 1 5 0',
  ' -5  SYZ 1 1 6 0',
  dataLine(1, [100, 0, 0, 0, 0, 0]),
  dataLine(2, [-20, 5, 5, 10, 0, 0]),
  ' -3',
  ' 9999',
].join('\n');

describe('parseFrd', () => {
  it('解析固定列宽的位移与应力结果并计算 von Mises 极值', () => {
    const parsed = parseFrd(fixedWidthFrd, 2);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.stepCount).toBe(1);
    expect(parsed.value.displacement.rows).toHaveLength(2);
    expect(parsed.value.maxDisplacementMagnitude.entityId).toBe(2);
    expect(parsed.value.maxDisplacementMagnitude.value).toBeCloseTo(5, 6);
    expect(parsed.value.maxVonMises?.value).toBeCloseTo(100, 6);
    expect(parsed.value.minVonMises?.value).toBeCloseTo(Math.sqrt(925), 6);
  });

  it('兼容空白分隔的结果行', () => {
    const loose = [
      ' -4 DISP',
      ' -5 D1',
      ' -5 D2',
      ' -5 D3',
      ' -1 1 0.1 0.2 0.3',
      ' -3',
      ' 9999',
    ].join('\n');
    const parsed = parseFrd(loose);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.maxDisplacementMagnitude.value).toBeCloseTo(Math.hypot(0.1, 0.2, 0.3), 6);
  });

  it('缺少位移块或节点数不一致时明确报错', () => {
    const noDisp = ' -4  STRESS\n -5  SXX\n -3\n 9999';
    expect(parseFrd(noDisp).ok).toBe(false);
    expect(parseFrd(fixedWidthFrd, 3).ok).toBe(false);
  });

  it('兼容 CalculiX 额外声明的 ALL 派生分量', () => {
    const withAll = [
      ' -4  DISP 4 1',
      ' -5  D1',
      ' -5  D2',
      ' -5  D3',
      ' -5  ALL',
      dataLine(1, [0.3, 0.4, 0]),
      ' -3',
      ' 9999',
    ].join('\n');
    const parsed = parseFrd(withAll);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.maxDisplacementMagnitude.value).toBeCloseTo(0.5, 6);
  });

  it('缺少应力块时给出警告而不是伪造应力', () => {
    const onlyDisp = [
      ' -4  DISP 3 1',
      ' -5  D1',
      ' -5  D2',
      ' -5  D3',
      dataLine(1, [0.1, 0, 0]),
      ' -3',
      ' 9999',
    ].join('\n');
    const parsed = parseFrd(onlyDisp);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.stress).toBeUndefined();
    expect(parsed.value.maxVonMises).toBeUndefined();
    expect(parsed.value.warnings.some((warning) => warning.includes('STRESS'))).toBe(true);
  });
});
