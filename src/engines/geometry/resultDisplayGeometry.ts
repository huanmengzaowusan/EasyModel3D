/**
 * 结果云图的显示几何（阶段 11）。
 *
 * 从 MeshData 与 SimulationResult 构造带顶点色的 Three.js 几何：
 * - 节点位置 = 原始坐标 + 变形比例 × 位移；
 * - 顶点颜色 = 颜色映射（当前场量、按数值范围归一化）。
 *
 * 本模块不修改 MeshData 与 SimulationResult 的任何数据，
 * 原始网格始终保留未变形状态。
 */

import * as THREE from 'three';
import type { MeshData } from '../../core/simulation/types';
import type { ResultFieldKey, SimulationResult } from '../../core/simulation/resultModel';
import { resultFieldValues, valuesRange } from '../../core/simulation/resultModel';
import { colorForValue } from '../../core/postprocess/colormap';

/** 云图显示几何与色标范围。 */
export interface ResultSurfaceGeometry {
  geometry: THREE.BufferGeometry;
  /** 当前场量的数值范围（与图例一致）。 */
  range: { min: number; max: number };
}

/**
 * 构造云图表面几何（使用网格表面三角形）。
 *
 * @param mesh 网格数据（不被修改）
 * @param result 求解结果（不被修改）
 * @param field 云图场量
 * @param deformationScale 变形比例：1 为真实比例，0 为不变形，>1 为放大
 */
export function createResultSurfaceGeometry(
  mesh: MeshData,
  result: SimulationResult,
  field: ResultFieldKey,
  deformationScale: number,
): ResultSurfaceGeometry | null {
  const values = resultFieldValues(result, field);
  if (!values || values.length !== mesh.nodeCount) {
    return null;
  }
  const range = valuesRange(values);
  if (!range) {
    return null;
  }

  const scale = Number.isFinite(deformationScale) ? deformationScale : 1;
  const nodeCount = mesh.nodeCount;
  const positions = new Float32Array(nodeCount * 3);
  const colors = new Float32Array(nodeCount * 3);
  for (let index = 0; index < nodeCount; index += 1) {
    positions[index * 3] =
      mesh.nodes[index * 3] + scale * result.displacement[index * 3];
    positions[index * 3 + 1] =
      mesh.nodes[index * 3 + 1] + scale * result.displacement[index * 3 + 1];
    positions[index * 3 + 2] =
      mesh.nodes[index * 3 + 2] + scale * result.displacement[index * 3 + 2];

    const color = colorForValue(values[index], range.min, range.max);
    colors[index * 3] = color[0];
    colors[index * 3 + 1] = color[1];
    colors[index * 3 + 2] = color[2];
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(mesh.surfaceTriangles);
  geometry.computeVertexNormals();
  return { geometry, range };
}
