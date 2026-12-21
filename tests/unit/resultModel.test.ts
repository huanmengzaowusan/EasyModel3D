import { describe, expect, it } from 'vitest';
import { createCantileverMesh } from '../helpers/cantileverMesh';
import {
  buildSimulationResult,
  isResultStale,
  resultFieldValues,
  valuesRange,
  type SimulationResult,
} from '../../src/core/simulation/resultModel';
import type { FieldBlock, ParsedSolverResult } from '../../src/core/simulation/solverTypes';

/** 构造一个最小可用的解析结果：位移沿 x 线性，应力每单元恒定。 */
function createParsedResult(
  mesh: ReturnType<typeof createCantileverMesh>,
  overrides?: { stressMissing?: boolean; badNodeId?: number; badElementId?: number },
): ParsedSolverResult {
  const nodeCount = mesh.nodeCount;
  const displacement: FieldBlock = {
    name: 'DISP',
    components: ['D1', 'D2', 'D3', 'ALL'],
    rows:
      mesh.nodes.length === 0
        ? []
        : Array.from({ length: nodeCount }, (_, index) => ({
            entityId: index + 1,
            values: [0.001 * (index + 1), 0, 0],
          })),
  };
  if (overrides?.badNodeId !== undefined) {
    displacement.rows.push({ entityId: overrides.badNodeId, values: [1, 0, 0] });
  }

  const blocks: ParsedSolverResult = {
    stepCount: 1,
    displacement,
    maxDisplacementMagnitude: { entityId: nodeCount, value: 0.001 * nodeCount },
    warnings: [],
  };

  if (!overrides?.stressMissing) {
    const stress: FieldBlock = {
      name: 'STRESS',
      components: ['SXX', 'SYY', 'SZZ', 'SXY', 'SXZ', 'SYZ'],
      rows: Array.from({ length: mesh.tetCount }, (_, index) => ({
        // 每单元恒定应力：SXX = 10 * (单元号)，其余为 0 → von Mises = SXX。
        entityId: overrides?.badElementId === index + 1 ? mesh.tetCount + 100 : index + 1,
        values: [10 * (index + 1), 0, 0, 0, 0, 0],
      })),
    };
    blocks.stress = stress;
    blocks.maxVonMises = { entityId: mesh.tetCount, value: 10 * mesh.tetCount };
    blocks.minVonMises = { entityId: 1, value: 10 };
  }
  return blocks;
}

describe('buildSimulationResult', () => {
  const mesh = createCantileverMesh({ length: 100, width: 10, height: 10, nx: 4, ny: 1, nz: 1 });

  it('把 1 基节点号映射到 0 基索引并计算位移量值', () => {
    const built = buildSimulationResult(createParsedResult(mesh), mesh, {
      meshObjectId: 'mesh-1',
      solverVersion: '2.22',
      solvedAt: '2026-12-20T00:00:00.000Z',
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const result = built.value;
    expect(result.nodeCount).toBe(mesh.nodeCount);
    expect(result.displacement).toHaveLength(3 * mesh.nodeCount);
    // 节点号 1（索引 0）位移 x = 0.001。
    expect(result.displacement[0]).toBeCloseTo(0.001, 12);
    // 最后一个节点位移最大。
    expect(result.maxDisplacement.nodeIndex).toBe(mesh.nodeCount - 1);
    expect(result.maxDisplacement.value).toBeCloseTo(0.001 * mesh.nodeCount, 12);
    expect(result.displacementMagnitude[mesh.nodeCount - 1]).toBeCloseTo(
      0.001 * mesh.nodeCount,
      12,
    );
    expect(result.solverVersion).toBe('2.22');
    expect(result.meshObjectId).toBe('mesh-1');
    expect(result.meshSourceSignature).toBe(mesh.sourceSignature);
  });

  it('把单元应力按相邻单元平均到节点', () => {
    const built = buildSimulationResult(createParsedResult(mesh), mesh, {
      meshObjectId: 'mesh-1',
      solverVersion: null,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;

    const vonMises = built.value.vonMises;
    expect(vonMises).not.toBeNull();
    if (!vonMises) return;

    // 单元应力 = 10 * 单元号；节点应力是相邻单元的平均值，
    // 因此必须落在最小与最大单元应力之间。
    const minElement = 10;
    const maxElement = 10 * mesh.tetCount;
    for (const value of vonMises) {
      expect(value).toBeGreaterThanOrEqual(minElement - 1e-9);
      expect(value).toBeLessThanOrEqual(maxElement + 1e-9);
    }
    // 节点极值来自平均，不超过对应单元极值。
    expect(built.value.maxVonMises?.value).toBeLessThanOrEqual(maxElement + 1e-9);
    expect(built.value.maxVonMises?.value).toBeGreaterThan(minElement);
    expect(built.value.minVonMises?.value).toBeGreaterThanOrEqual(minElement - 1e-9);
    // 每个节点至少属于一个四面体，不应出现孤儿提示。
    expect(built.value.warnings.some((message) => message.includes('不属于任何四面体'))).toBe(
      false,
    );
  });

  it('没有应力块时 vonMises 为 null 且给出警告', () => {
    const built = buildSimulationResult(createParsedResult(mesh, { stressMissing: true }), mesh, {
      meshObjectId: 'mesh-1',
      solverVersion: null,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value.vonMises).toBeNull();
    expect(built.value.maxVonMises).toBeNull();
    expect(built.value.warnings.some((message) => message.includes('STRESS'))).toBe(true);
  });

  it('节点号越界时明确失败，不静默丢弃数据', () => {
    const built = buildSimulationResult(
      createParsedResult(mesh, { badNodeId: mesh.nodeCount + 5 }),
      mesh,
      { meshObjectId: 'mesh-1', solverVersion: null },
    );
    expect(built.ok).toBe(false);
    if (built.ok) return;
    expect(built.errors.some((message) => message.includes('超出网格节点范围'))).toBe(true);
  });

  it('单元号越界时跳过并给出警告', () => {
    const built = buildSimulationResult(createParsedResult(mesh, { badElementId: 2 }), mesh, {
      meshObjectId: 'mesh-1',
      solverVersion: null,
    });
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.value.warnings.some((message) => message.includes('超出网格范围'))).toBe(true);
    // 被跳过的单元不贡献应力，节点应力仍处于有效范围。
    expect(built.value.maxVonMises?.value ?? 0).toBeGreaterThan(0);
    expect(built.value.maxVonMises?.value ?? 0).toBeLessThanOrEqual(10 * mesh.tetCount + 1e-9);
  });
});

describe('resultFieldValues / valuesRange', () => {
  const mesh = createCantileverMesh({ length: 50, width: 10, height: 10, nx: 2, ny: 1, nz: 1 });
  const built = buildSimulationResult(createParsedResult(mesh), mesh, {
    meshObjectId: 'mesh-1',
    solverVersion: null,
  });
  const result = built.ok ? (built.value as SimulationResult) : null;

  it('位移分量场与交错数组一致', () => {
    expect(result).not.toBeNull();
    if (!result) return;
    const ux = resultFieldValues(result, 'displacement-x');
    expect(ux).not.toBeNull();
    expect(ux?.length).toBe(mesh.nodeCount);
    expect(ux?.[0]).toBeCloseTo(0.001, 12);
    const uy = resultFieldValues(result, 'displacement-y');
    expect(uy?.every((value) => value === 0)).toBe(true);
  });

  it('von Mises 场直接返回节点应力', () => {
    expect(result).not.toBeNull();
    if (!result) return;
    const values = resultFieldValues(result, 'von-mises');
    expect(values?.length).toBe(mesh.nodeCount);
  });

  it('范围计算覆盖全部有限值', () => {
    const range = valuesRange(result?.displacementMagnitude ?? []);
    expect(range?.min).toBeCloseTo(0.001, 12);
    expect(range?.max).toBeCloseTo(0.001 * mesh.nodeCount, 12);
    expect(valuesRange([])).toBeNull();
  });
});

describe('isResultStale', () => {
  const mesh = createCantileverMesh({ length: 50, width: 10, height: 10, nx: 2, ny: 1, nz: 1 });
  const built = buildSimulationResult(createParsedResult(mesh), mesh, {
    meshObjectId: 'mesh-1',
    solverVersion: null,
  });
  const result = built.ok ? built.value : null;
  if (!result) throw new Error('夹具构建失败');

  it('网格与签名一致时结果有效', () => {
    expect(isResultStale(result, mesh)).toEqual({ stale: false, reason: null });
  });

  it('网格被删除时结果过期', () => {
    const state = isResultStale(result, null);
    expect(state.stale).toBe(true);
    expect(state.reason).toContain('删除');
  });

  it('签名变化时结果过期', () => {
    const modified = { ...mesh, sourceSignature: 'changed-signature' };
    const state = isResultStale(result, modified);
    expect(state.stale).toBe(true);
    expect(state.reason).toContain('修改');
  });

  it('节点数变化时结果过期', () => {
    const regenerated = { ...mesh, nodeCount: mesh.nodeCount + 3 };
    expect(isResultStale(result, regenerated).stale).toBe(true);
  });
});
