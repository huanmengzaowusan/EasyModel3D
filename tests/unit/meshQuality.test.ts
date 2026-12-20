import { describe, expect, it } from 'vitest';
import {
  ASPECT_RATIO_CAP,
  computeMeshQuality,
  tetAspectRatio,
  tetSignedVolume,
} from '../../src/core/simulation/meshQuality';

/** 单位直角四面体：(0,0,0) (1,0,0) (0,1,0) (0,0,1)，体积 1/6。 */
const UNIT_TET_POSITIONS = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1];
const UNIT_TET = [0, 1, 2, 3];

describe('四面体体积', () => {
  it('单位四面体体积为 1/6', () => {
    expect(tetSignedVolume(UNIT_TET_POSITIONS, 0, 1, 2, 3)).toBeCloseTo(1 / 6, 12);
  });

  it('翻转节点顺序得到负体积', () => {
    expect(tetSignedVolume(UNIT_TET_POSITIONS, 0, 2, 1, 3)).toBeCloseTo(-1 / 6, 12);
  });
});

describe('四面体长宽比', () => {
  it('单位四面体长宽比为 √2（最长体对角 / 最短边）', () => {
    expect(tetAspectRatio(UNIT_TET_POSITIONS, 0, 1, 2, 3)).toBeCloseTo(Math.SQRT2, 9);
  });

  it('退化单元（零边长）按封顶值处理', () => {
    const degenerate = [0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1];
    expect(tetAspectRatio(degenerate, 0, 1, 2, 3)).toBe(ASPECT_RATIO_CAP);
  });
});

describe('网格质量汇总', () => {
  it('单个有效四面体的汇总指标', () => {
    const summary = computeMeshQuality(UNIT_TET_POSITIONS, UNIT_TET);
    expect(summary.tetCount).toBe(1);
    expect(summary.nodeCount).toBe(4);
    expect(summary.minVolume).toBeCloseTo(1 / 6, 12);
    expect(summary.maxVolume).toBeCloseTo(1 / 6, 12);
    expect(summary.negativeVolumeCount).toBe(0);
    expect(summary.meshVolume).toBeCloseTo(1 / 6, 12);
    expect(summary.maxAspectRatio).toBeCloseTo(Math.SQRT2, 9);
    expect(summary.meanAspectRatio).toBeCloseTo(Math.SQRT2, 9);
  });

  it('检测翻转单元并计入负体积数量', () => {
    // 第二个四面体是第一个沿 x 平移 10 后的翻转副本。
    const positions = [
      ...UNIT_TET_POSITIONS,
      10, 0, 0,
      11, 0, 0,
      10, 1, 0,
      10, 0, -1,
    ];
    const tets = [...UNIT_TET, 4, 5, 6, 7];
    const summary = computeMeshQuality(positions, tets);
    expect(summary.tetCount).toBe(2);
    expect(summary.negativeVolumeCount).toBe(1);
    expect(summary.meshVolume).toBeCloseTo(0, 12);
    expect(summary.minVolume).toBeCloseTo(-1 / 6, 12);
    expect(summary.maxVolume).toBeCloseTo(1 / 6, 12);
  });

  it('网格化体积等于各单元体积之和', () => {
    const positions = [
      ...UNIT_TET_POSITIONS,
      10, 0, 0,
      11, 0, 0,
      10, 1, 0,
      10, 0, 1,
    ];
    const summary = computeMeshQuality(positions, [...UNIT_TET, 4, 5, 6, 7]);
    expect(summary.meshVolume).toBeCloseTo(1 / 3, 12);
  });

  it('空网格返回全零摘要', () => {
    const summary = computeMeshQuality([], []);
    expect(summary.tetCount).toBe(0);
    expect(summary.nodeCount).toBe(0);
    expect(summary.meshVolume).toBe(0);
    expect(summary.negativeVolumeCount).toBe(0);
  });
});
