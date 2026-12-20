/**
 * 悬臂梁教学基准网格夹具（仅用于单元测试与实机验证脚本）。
 *
 * 规则长方体  x∈[0, L], y∈[-h/2, h/2], z∈[-b/2, b/2]；
 * 每个六面体按奇偶一致的 Kuhn 划分拆成 6 个 Tet4，保证相邻单元面一致。
 * 面组 tag：1 = 固定端 x=0，2 = 自由端 x=L，3~6 = 其余四个侧面。
 */

import { computeMeshQuality } from '../../src/core/simulation/meshQuality';
import type { MeshData } from '../../src/core/simulation/types';

export interface CantileverMeshOptions {
  length: number;
  width: number;
  height: number;
  nx: number;
  ny: number;
  nz: number;
}

/** 生成规则四面体网格与面组；尺寸单位为 mm。 */
export function createCantileverMesh(options: CantileverMeshOptions): MeshData {
  const { length, width, height, nx, ny, nz } = options;
  if (![nx, ny, nz].every((count) => Number.isInteger(count) && count > 0)) {
    throw new Error('网格分段数必须为正整数');
  }

  const nodes: number[] = [];
  const nodeIndex = (i: number, j: number, k: number): number =>
    i * (ny + 1) * (nz + 1) + j * (nz + 1) + k;
  for (let i = 0; i <= nx; i += 1) {
    const x = (length * i) / nx;
    for (let j = 0; j <= ny; j += 1) {
      const y = -height / 2 + (height * j) / ny;
      for (let k = 0; k <= nz; k += 1) {
        const z = -width / 2 + (width * k) / nz;
        nodes.push(x, y, z);
      }
    }
  }

  const tets: number[] = [];
  const addTet = (a: number, b: number, c: number, d: number): void => {
    const ax = nodes[a * 3];
    const ay = nodes[a * 3 + 1];
    const az = nodes[a * 3 + 2];
    const ux = nodes[b * 3] - ax;
    const uy = nodes[b * 3 + 1] - ay;
    const uz = nodes[b * 3 + 2] - az;
    const vx = nodes[c * 3] - ax;
    const vy = nodes[c * 3 + 1] - ay;
    const vz = nodes[c * 3 + 2] - az;
    const wx = nodes[d * 3] - ax;
    const wy = nodes[d * 3 + 1] - ay;
    const wz = nodes[d * 3 + 2] - az;
    const volume = ux * (vy * wz - vz * wy) + uy * (vz * wx - vx * wz) + uz * (vx * wy - vy * wx);
    // 保证正体积（CalculiX 与质量统计都依赖一致的单元朝向）。
    tets.push(a, volume >= 0 ? b : c, volume >= 0 ? c : b, d);
  };

  for (let i = 0; i < nx; i += 1) {
    for (let j = 0; j < ny; j += 1) {
      for (let k = 0; k < nz; k += 1) {
        const v = [
          nodeIndex(i, j, k),
          nodeIndex(i + 1, j, k),
          nodeIndex(i + 1, j + 1, k),
          nodeIndex(i, j + 1, k),
          nodeIndex(i, j, k + 1),
          nodeIndex(i + 1, j, k + 1),
          nodeIndex(i + 1, j + 1, k + 1),
          nodeIndex(i, j + 1, k + 1),
        ];
        if ((i + j + k) % 2 === 0) {
          addTet(v[0], v[1], v[2], v[6]);
          addTet(v[0], v[2], v[3], v[6]);
          addTet(v[0], v[3], v[7], v[6]);
          addTet(v[0], v[7], v[4], v[6]);
          addTet(v[0], v[4], v[5], v[6]);
          addTet(v[0], v[5], v[1], v[6]);
        } else {
          addTet(v[1], v[2], v[3], v[7]);
          addTet(v[1], v[3], v[0], v[7]);
          addTet(v[1], v[0], v[4], v[7]);
          addTet(v[1], v[4], v[5], v[7]);
          addTet(v[1], v[5], v[6], v[7]);
          addTet(v[1], v[6], v[2], v[7]);
        }
      }
    }
  }

  const surfaceTriangles: number[] = [];
  const groups = new Map<number, number[]>([
    [1, []],
    [2, []],
    [3, []],
    [4, []],
    [5, []],
    [6, []],
  ]);
  const addFace = (tag: number, a: number, b: number, c: number, d: number): void => {
    const bucket = groups.get(tag);
    if (!bucket) throw new Error(`未知面组 ${tag}`);
    bucket.push(surfaceTriangles.length / 3);
    surfaceTriangles.push(a, b, c);
    bucket.push(surfaceTriangles.length / 3);
    surfaceTriangles.push(a, c, d);
  };

  for (let i = 0; i < nx; i += 1) {
    for (let j = 0; j < ny; j += 1) {
      for (let k = 0; k < nz; k += 1) {
        const v = [
          nodeIndex(i, j, k),
          nodeIndex(i + 1, j, k),
          nodeIndex(i + 1, j + 1, k),
          nodeIndex(i, j + 1, k),
          nodeIndex(i, j, k + 1),
          nodeIndex(i + 1, j, k + 1),
          nodeIndex(i + 1, j + 1, k + 1),
          nodeIndex(i, j + 1, k + 1),
        ];
        if (i === 0) addFace(1, v[0], v[4], v[7], v[3]);
        if (i === nx - 1) addFace(2, v[1], v[2], v[6], v[5]);
        if (j === 0) addFace(3, v[0], v[1], v[5], v[4]);
        if (j === ny - 1) addFace(4, v[3], v[7], v[6], v[2]);
        if (k === 0) addFace(5, v[0], v[3], v[2], v[1]);
        if (k === nz - 1) addFace(6, v[4], v[5], v[6], v[7]);
      }
    }
  }

  return {
    sourceObjectId: 'beam-source',
    sourceSignature: 'fixture-signature',
    settings: { elementSize: Math.min(length / nx, width / nz, height / ny) },
    nodes,
    nodeCount: nodes.length / 3,
    tets,
    tetCount: tets.length / 4,
    surfaceTriangles,
    surfaceTriangleCount: surfaceTriangles.length / 3,
    surfaceGroups: [...groups.entries()]
      .filter(([, triangleIndices]) => triangleIndices.length > 0)
      .map(([entityTag, triangleIndices]) => ({ entityTag, triangleIndices })),
    quality: computeMeshQuality(nodes, tets),
    generator: 'test-fixture',
  };
}
