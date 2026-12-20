import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createCantileverMesh } from '../helpers/cantileverMesh';
import { buildSimulationResult } from '../../src/core/simulation/resultModel';
import type { SimulationResult } from '../../src/core/simulation/resultModel';
import { createResultSurfaceGeometry } from '../../src/engines/geometry/resultDisplayGeometry';
import { colorForValue } from '../../src/core/postprocess/colormap';
import type { ParsedSolverResult } from '../../src/core/simulation/solverTypes';

const mesh = createCantileverMesh({ length: 100, width: 10, height: 10, nx: 4, ny: 1, nz: 1 });

function buildResult(): SimulationResult {
  const parsed: ParsedSolverResult = {
    stepCount: 1,
    displacement: {
      name: 'DISP',
      components: ['D1', 'D2', 'D3'],
      rows: Array.from({ length: mesh.nodeCount }, (_, index) => ({
        entityId: index + 1,
        // x 方向线性位移：自由端最大 1 mm。
        values: [index / (mesh.nodeCount - 1), 0, 0],
      })),
    },
    stress: {
      name: 'STRESS',
      components: ['SXX', 'SYY', 'SZZ', 'SXY', 'SXZ', 'SYZ'],
      rows: Array.from({ length: mesh.tetCount }, (_, index) => ({
        entityId: index + 1,
        values: [50, 0, 0, 0, 0, 0],
      })),
    },
    maxDisplacementMagnitude: { entityId: mesh.nodeCount, value: 1 },
    warnings: [],
  };
  const built = buildSimulationResult(parsed, mesh, { meshObjectId: 'm', solverVersion: null });
  if (!built.ok) {
    throw new Error(built.errors.join(';'));
  }
  return built.value;
}

describe('createResultSurfaceGeometry', () => {
  const result = buildResult();

  it('真实比例变形：顶点位置 = 原坐标 + 位移，原始网格不被修改', () => {
    const built = createResultSurfaceGeometry(mesh, result, 'displacement-magnitude', 1);
    expect(built).not.toBeNull();
    if (!built) return;

    const position = built.geometry.getAttribute('position') as THREE.BufferAttribute;
    expect(position.count).toBe(mesh.nodeCount);
    // 最后一个节点（自由端 x=100）位移 x=1 → 变形后 x=101。
    const lastIndex = mesh.nodeCount - 1;
    expect(position.getX(lastIndex)).toBeCloseTo(101, 10);
    expect(position.getY(lastIndex)).toBeCloseTo(mesh.nodes[lastIndex * 3 + 1], 12);
    // 第一个节点（固定端）位移为 0。
    expect(position.getX(0)).toBeCloseTo(0, 12);
    // 原始网格数据保持不变。
    expect(mesh.nodes[mesh.nodes.length - 3]).toBe(100);
  });

  it('变形比例 0 时不变形，比例 2 时位移加倍', () => {
    const undeformed = createResultSurfaceGeometry(mesh, result, 'displacement-x', 0);
    const doubled = createResultSurfaceGeometry(mesh, result, 'displacement-x', 2);
    expect(undeformed).not.toBeNull();
    expect(doubled).not.toBeNull();
    if (!undeformed || !doubled) return;

    const p0 = undeformed.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p2 = doubled.geometry.getAttribute('position') as THREE.BufferAttribute;
    const lastIndex = mesh.nodeCount - 1;
    expect(p0.getX(lastIndex)).toBeCloseTo(100, 12);
    expect(p2.getX(lastIndex)).toBeCloseTo(102, 10);
  });

  it('顶点颜色按场量范围归一化并与图例色带一致', () => {
    const built = createResultSurfaceGeometry(mesh, result, 'displacement-x', 1);
    expect(built).not.toBeNull();
    if (!built) return;
    // 位移 x 分量范围 [0, 1]。
    expect(built.range.min).toBeCloseTo(0, 12);
    expect(built.range.max).toBeCloseTo(1, 12);

    const color = built.geometry.getAttribute('color') as THREE.BufferAttribute;
    expect(color.count).toBe(mesh.nodeCount);
    // 低值端 = colorForValue(0, 0, 1)。
    const lowExpected = colorForValue(0, built.range.min, built.range.max);
    expect(color.getX(0)).toBeCloseTo(lowExpected[0], 6);
    expect(color.getZ(0)).toBeCloseTo(lowExpected[2], 6);
    // 高值端偏红。
    const lastIndex = mesh.nodeCount - 1;
    expect(color.getX(lastIndex)).toBeGreaterThan(color.getZ(lastIndex));
  });

  it('几何体包含表面三角形索引', () => {
    const built = createResultSurfaceGeometry(mesh, result, 'von-mises', 1);
    expect(built).not.toBeNull();
    if (!built) return;
    const index = built.geometry.getIndex();
    expect(index?.count).toBe(mesh.surfaceTriangleCount * 3);
  });

  it('缺少场量数据时返回 null（不伪造云图）', () => {
    const noStress = { ...result, vonMises: null };
    expect(createResultSurfaceGeometry(mesh, noStress, 'von-mises', 1)).toBeNull();
  });
});
