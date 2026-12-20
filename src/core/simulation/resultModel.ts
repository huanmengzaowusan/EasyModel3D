/**
 * 分析结果数据模型（核心领域层，阶段 11）。
 *
 * 把阶段 10 的 FRD 解析结果转换为与网格节点对齐的可显示数据：
 * - FRD 的节点号与单元号均为 1 基，MeshData 数组为 0 基索引；
 * - CalculiX 的 STRESS 块按单元给出应力，节点应力取相邻单元的平均值；
 * - 本模块不生成、不修改任何求解数据，只做对齐、平均与极值统计。
 *
 * 单位约定与阶段 9/10 一致：位移 mm，应力 MPa。
 */

import type { MeshData } from './types';
import { computeVonMises, getStressColumns } from './frdParser';
import type { ParsedSolverResult } from './solverTypes';

/** 结果云图可选择的场量。 */
export type ResultFieldKey =
  | 'displacement-magnitude'
  | 'displacement-x'
  | 'displacement-y'
  | 'displacement-z'
  | 'von-mises';

/** 场量的界面名称与单位（长度 mm、应力 MPa，禁止隐式换算）。 */
export const RESULT_FIELD_LABELS: Record<ResultFieldKey, string> = {
  'displacement-magnitude': '位移量值',
  'displacement-x': '位移 X 分量',
  'displacement-y': '位移 Y 分量',
  'displacement-z': '位移 Z 分量',
  'von-mises': 'von Mises 应力',
};

export const RESULT_FIELD_UNITS: Record<ResultFieldKey, string> = {
  'displacement-magnitude': 'mm',
  'displacement-x': 'mm',
  'displacement-y': 'mm',
  'displacement-z': 'mm',
  'von-mises': 'MPa',
};

/** 某个极值及其所在节点（0 基索引，界面显示时 +1 转为节点号）。 */
export interface ResultExtremeAtNode {
  nodeIndex: number;
  value: number;
}

/**
 * 与网格节点对齐的静力学结果（会话内保存，不写入 .em3d）。
 *
 * displacement 按 0 基节点索引以 x,y,z 交错存放，长度 = 3 * nodeCount；
 * vonMises 每节点一个值，没有应力结果时为 null。
 */
export interface SimulationResult {
  /** 结果对应的网格对象 ID。 */
  meshObjectId: string;
  /** 求解时网格的源对象签名；与当前网格不一致说明结果已过期。 */
  meshSourceSignature: string;
  /** 求解器版本（例如 "2.22"），未知时为 null。 */
  solverVersion: string | null;
  /** 求解完成时间（ISO 字符串）。 */
  solvedAt: string;
  nodeCount: number;
  tetCount: number;
  /** 节点位移分量（mm），x,y,z 交错。 */
  displacement: number[];
  /** 节点位移量值（mm）。 */
  displacementMagnitude: number[];
  /** 节点 von Mises 应力（MPa），由相邻单元应力平均；无应力结果时为 null。 */
  vonMises: number[] | null;
  maxDisplacement: ResultExtremeAtNode;
  maxVonMises: ResultExtremeAtNode | null;
  minVonMises: ResultExtremeAtNode | null;
  /** 求解与对齐过程中的非致命提示。 */
  warnings: string[];
}

export type SimulationResultBuild =
  | { ok: true; value: SimulationResult }
  | { ok: false; errors: string[] };

/** 取某个场量在所有节点上的数值；结果不存在时返回 null。 */
export function resultFieldValues(
  result: SimulationResult,
  field: ResultFieldKey,
): number[] | null {
  switch (field) {
    case 'displacement-magnitude':
      return result.displacementMagnitude;
    case 'displacement-x':
      return result.displacement.filter((_, index) => index % 3 === 0);
    case 'displacement-y':
      return result.displacement.filter((_, index) => index % 3 === 1);
    case 'displacement-z':
      return result.displacement.filter((_, index) => index % 3 === 2);
    case 'von-mises':
      return result.vonMises;
    default:
      return null;
  }
}

/** 数值范围（供颜色映射与图例使用）；空数组返回 null。 */
export function valuesRange(values: number[]): { min: number; max: number } | null {
  if (values.length === 0) {
    return null;
  }
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of values) {
    if (!Number.isFinite(value)) {
      continue;
    }
    if (value < min) {
      min = value;
    }
    if (value > max) {
      max = value;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return null;
  }
  return { min, max };
}

/**
 * 把 FRD 解析结果与网格对齐，构建可显示、可导出的结果数据。
 *
 * 位移节点号必须是 1..nodeCount（CalculiX 与 .inp 使用相同 1 基编号），
 * 越界视为结果与网格不一致，直接失败；单元号越界则跳过并给出警告。
 */
export function buildSimulationResult(
  parsed: ParsedSolverResult,
  mesh: MeshData,
  meta: { meshObjectId: string; solverVersion: string | null; solvedAt?: string },
): SimulationResultBuild {
  const errors: string[] = [];
  const warnings: string[] = [...parsed.warnings];

  const nodeCount = mesh.nodeCount;
  const displacement = new Array<number>(3 * nodeCount).fill(0);
  const displacementMagnitude = new Array<number>(nodeCount).fill(0);

  const d1 = parsed.displacement.components.indexOf('D1');
  const d2 = parsed.displacement.components.indexOf('D2');
  const d3 = parsed.displacement.components.indexOf('D3');
  if (d1 < 0 || d2 < 0 || d3 < 0) {
    return { ok: false, errors: ['DISP 位移块缺少 D1 / D2 / D3 分量'] };
  }

  for (const row of parsed.displacement.rows) {
    const index = row.entityId - 1;
    if (!Number.isInteger(index) || index < 0 || index >= nodeCount) {
      errors.push(`位移结果的节点号 ${row.entityId} 超出网格节点范围（1 ~ ${nodeCount}）`);
      continue;
    }
    const ux = row.values[d1] ?? 0;
    const uy = row.values[d2] ?? 0;
    const uz = row.values[d3] ?? 0;
    displacement[index * 3] = ux;
    displacement[index * 3 + 1] = uy;
    displacement[index * 3 + 2] = uz;
    displacementMagnitude[index] = Math.hypot(ux, uy, uz);
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  let maxDisplacement: ResultExtremeAtNode = { nodeIndex: 0, value: 0 };
  for (let index = 0; index < nodeCount; index += 1) {
    const value = displacementMagnitude[index];
    if (value > maxDisplacement.value) {
      maxDisplacement = { nodeIndex: index, value };
    }
  }

  // 单元应力 → 节点应力：相邻单元平均。
  let vonMises: number[] | null = null;
  let maxVonMises: ResultExtremeAtNode | null = null;
  let minVonMises: ResultExtremeAtNode | null = null;

  const stress = parsed.stress;
  if (stress && stress.rows.length > 0) {
    const columns = getStressColumns(stress);
    if (columns.xx >= 0 && columns.yy >= 0 && columns.zz >= 0) {
      const sums = new Array<number>(nodeCount).fill(0);
      const counts = new Array<number>(nodeCount).fill(0);
      let skippedElements = 0;
      for (const row of stress.rows) {
        const elementIndex = row.entityId - 1;
        if (!Number.isInteger(elementIndex) || elementIndex < 0 || elementIndex >= mesh.tetCount) {
          skippedElements += 1;
          continue;
        }
        const value = computeVonMises(row.values, columns);
        for (let corner = 0; corner < 4; corner += 1) {
          const nodeIndex = mesh.tets[elementIndex * 4 + corner];
          if (nodeIndex < 0 || nodeIndex >= nodeCount) {
            continue;
          }
          sums[nodeIndex] += value;
          counts[nodeIndex] += 1;
        }
      }
      if (skippedElements > 0) {
        warnings.push(`${skippedElements} 个单元应力记录的单元号超出网格范围，已跳过`);
      }

      vonMises = new Array<number>(nodeCount).fill(0);
      let orphans = 0;
      for (let index = 0; index < nodeCount; index += 1) {
        if (counts[index] > 0) {
          vonMises[index] = sums[index] / counts[index];
        } else {
          orphans += 1;
        }
      }
      if (orphans > 0) {
        warnings.push(`${orphans} 个节点不属于任何四面体单元，其节点应力记为 0`);
      }

      for (let index = 0; index < nodeCount; index += 1) {
        const value = vonMises[index];
        if (maxVonMises === null || value > maxVonMises.value) {
          maxVonMises = { nodeIndex: index, value };
        }
        if (minVonMises === null || value < minVonMises.value) {
          minVonMises = { nodeIndex: index, value };
        }
      }
    } else {
      warnings.push('STRESS 块缺少正应力分量，未生成节点应力');
    }
  } else {
    warnings.push('求解结果中没有 STRESS 块，无法给出应力云图');
  }

  const value: SimulationResult = {
    meshObjectId: meta.meshObjectId,
    meshSourceSignature: mesh.sourceSignature,
    solverVersion: meta.solverVersion,
    solvedAt: meta.solvedAt ?? new Date().toISOString(),
    nodeCount,
    tetCount: mesh.tetCount,
    displacement,
    displacementMagnitude,
    vonMises,
    maxDisplacement,
    maxVonMises,
    minVonMises,
    warnings,
  };
  return { ok: true, value };
}

/**
 * 判断结果是否已与当前工程数据脱节。
 *
 * 网格对象被删除、或网格的源对象签名发生变化时，结果只具有参考意义，
 * 界面必须显式提示而不是静默继续展示。
 */
export function isResultStale(
  result: SimulationResult,
  mesh: MeshData | null,
): { stale: boolean; reason: string | null } {
  if (!mesh) {
    return { stale: true, reason: '结果对应的网格对象已被删除' };
  }
  if (mesh.nodeCount !== result.nodeCount || mesh.tetCount !== result.tetCount) {
    return {
      stale: true,
      reason: '网格已重新生成（节点或单元数发生变化），结果不再对应当前网格',
    };
  }
  if (mesh.sourceSignature !== result.meshSourceSignature) {
    return { stale: true, reason: '网格来源对象已修改，结果可能过期' };
  }
  return { stale: false, reason: null };
}
