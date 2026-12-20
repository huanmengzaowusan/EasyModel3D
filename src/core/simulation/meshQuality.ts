/**
 * 网格质量指标（核心领域层，阶段 9）。
 *
 * 针对线性四面体（Tet4）的纯函数计算：
 * - 带符号体积：识别翻转单元（负体积）；
 * - 长宽比：单元最长边 / 最短边（简单、确定性，不冒充专业质量度量）；
 * - 网格化体积：所有四面体带符号体积之和（近似值，
 *   与 B-rep 精确体积对比时必须注明口径差异）。
 *
 * 单位：mm、mm³。长宽比退化时按 1e6 封顶，保证 JSON 可序列化。
 */

import type { MeshQualitySummary } from './types';

/** 体积判零阈值（mm³）。 */
const VOLUME_EPSILON = 1e-9;

/** 最小边长下限（mm），避免退化单元除零。 */
const MIN_EDGE_EPSILON = 1e-12;

/** 长宽比封顶值。 */
export const ASPECT_RATIO_CAP = 1e6;

/** 计算一个四面体的带符号体积（mm³）。 */
export function tetSignedVolume(
  positions: readonly number[],
  a: number,
  b: number,
  c: number,
  d: number,
): number {
  const ax = positions[a * 3];
  const ay = positions[a * 3 + 1];
  const az = positions[a * 3 + 2];
  const b1x = positions[b * 3] - ax;
  const b1y = positions[b * 3 + 1] - ay;
  const b1z = positions[b * 3 + 2] - az;
  const c1x = positions[c * 3] - ax;
  const c1y = positions[c * 3 + 1] - ay;
  const c1z = positions[c * 3 + 2] - az;
  const d1x = positions[d * 3] - ax;
  const d1y = positions[d * 3 + 1] - ay;
  const d1z = positions[d * 3 + 2] - az;
  // (b-a) · ((c-a) × (d-a)) / 6
  const crossX = c1y * d1z - c1z * d1y;
  const crossY = c1z * d1x - c1x * d1z;
  const crossZ = c1x * d1y - c1y * d1x;
  return (b1x * crossX + b1y * crossY + b1z * crossZ) / 6;
}

/** 计算一个四面体的长宽比（最长边 / 最短边，封顶 1e6）。 */
export function tetAspectRatio(
  positions: readonly number[],
  a: number,
  b: number,
  c: number,
  d: number,
): number {
  const cornerIndices = [a, b, c, d];
  const edges: number[] = [];
  for (let i = 0; i < cornerIndices.length; i += 1) {
    for (let j = i + 1; j < cornerIndices.length; j += 1) {
      const pa = cornerIndices[i] * 3;
      const pb = cornerIndices[j] * 3;
      const dx = positions[pa] - positions[pb];
      const dy = positions[pa + 1] - positions[pb + 1];
      const dz = positions[pa + 2] - positions[pb + 2];
      edges.push(Math.hypot(dx, dy, dz));
    }
  }
  const longest = Math.max(...edges);
  const shortest = Math.min(...edges);
  return Math.min(ASPECT_RATIO_CAP, longest / Math.max(shortest, MIN_EDGE_EPSILON));
}

/** 汇总网格质量指标。tets 为空的网格返回全零摘要。 */
export function computeMeshQuality(
  positions: readonly number[],
  tets: readonly number[],
): MeshQualitySummary {
  const tetCount = tets.length / 4;
  if (tetCount === 0) {
    return {
      tetCount: 0,
      nodeCount: positions.length / 3,
      minVolume: 0,
      maxVolume: 0,
      negativeVolumeCount: 0,
      minAspectRatio: 0,
      maxAspectRatio: 0,
      meanAspectRatio: 0,
      meshVolume: 0,
    };
  }

  let minVolume = Number.POSITIVE_INFINITY;
  let maxVolume = Number.NEGATIVE_INFINITY;
  let negativeVolumeCount = 0;
  let meshVolume = 0;
  let minAspect = Number.POSITIVE_INFINITY;
  let maxAspect = 0;
  let aspectSum = 0;

  for (let index = 0; index < tetCount; index += 1) {
    const a = tets[index * 4];
    const b = tets[index * 4 + 1];
    const c = tets[index * 4 + 2];
    const d = tets[index * 4 + 3];
    const volume = tetSignedVolume(positions, a, b, c, d);
    if (volume < -VOLUME_EPSILON) {
      negativeVolumeCount += 1;
    }
    if (volume < minVolume) {
      minVolume = volume;
    }
    if (volume > maxVolume) {
      maxVolume = volume;
    }
    meshVolume += volume;

    const aspect = tetAspectRatio(positions, a, b, c, d);
    if (aspect < minAspect) {
      minAspect = aspect;
    }
    if (aspect > maxAspect) {
      maxAspect = aspect;
    }
    aspectSum += aspect;
  }

  return {
    tetCount,
    nodeCount: positions.length / 3,
    minVolume,
    maxVolume,
    negativeVolumeCount,
    minAspectRatio: minAspect,
    maxAspectRatio: maxAspect,
    meanAspectRatio: aspectSum / tetCount,
    meshVolume,
  };
}
