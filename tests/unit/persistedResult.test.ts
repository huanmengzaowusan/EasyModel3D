/**
 * 1.1.0 持久化结果：创建、有效性判定（valid/stale/corrupt/missing）与历史对比。
 */

import { describe, expect, it } from 'vitest';
import {
  comparePersistedResults,
  createPersistedResult,
  evaluateResultStatus,
  summarizeResult,
  type PersistedSimulationResult,
} from '../../src/core/simulation/resultModel';
import {
  computeCaseInputSignature,
  createSimulationCase,
} from '../../src/core/simulation/caseEditor';
import type { SimulationCase } from '../../src/core/simulation/types';
import type { MeshData } from '../../src/core/simulation/types';

function makeCase(overrides: Partial<SimulationCase> = {}): SimulationCase {
  return {
    ...createSimulationCase('mesh-1', '工况'),
    // 固定 ID：同一测试内多次构造得到同一工况，便于签名与引用比对。
    id: 'case-fixed',
    boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
    loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [2], components: [0, -100, 0] }],
    ...overrides,
  };
}

function makeMesh(overrides: Partial<MeshData> = {}): MeshData {
  return {
    sourceObjectId: 'body-1',
    sourceSignature: 'sig-a',
    settings: { elementSize: 5 },
    nodes: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10],
    nodeCount: 4,
    tets: [0, 1, 2, 3],
    tetCount: 1,
    surfaceTriangles: [0, 1, 2, 0, 1, 3],
    surfaceTriangleCount: 2,
    surfaceGroups: [],
    quality: {
      tetCount: 1,
      nodeCount: 4,
      minVolume: 1,
      maxVolume: 1,
      negativeVolumeCount: 0,
      minAspectRatio: 1,
      maxAspectRatio: 1,
      meanAspectRatio: 1,
      meshVolume: 1,
    },
    generator: 'test',
    ...overrides,
  };
}

function makePersisted(
  overrides: Partial<PersistedSimulationResult> = {},
): PersistedSimulationResult {
  const caseDefinition = makeCase();
  return {
    ...createPersistedResult(
      {
        meshObjectId: 'mesh-1',
        meshSourceSignature: 'sig-a',
        solverVersion: '2.22',
        solvedAt: '2026-12-20T08:00:00.000Z',
        nodeCount: 4,
        tetCount: 1,
        displacement: [0, 0, 0, 0.1, 0, 0, 0, 0.2, 0, 0, 0, 0.3],
        displacementMagnitude: [0, 0.1, 0.2, 0.3],
        vonMises: [1, 2, 3, 4],
        maxDisplacement: { nodeIndex: 3, value: 0.3 },
        maxVonMises: { nodeIndex: 3, value: 4 },
        minVonMises: { nodeIndex: 0, value: 1 },
        warnings: [],
      },
      {
        resultId: 'result-1',
        caseId: caseDefinition.id,
        inputSignature: computeCaseInputSignature(caseDefinition),
        sourceObjectSignature: 'sig-src',
      },
    ),
    ...overrides,
  };
}

const baseContext = (caseDefinition: SimulationCase | null, mesh: MeshData | null) => ({
  case: caseDefinition,
  mesh,
  currentCaseInputSignature: caseDefinition ? computeCaseInputSignature(caseDefinition) : null,
  currentSourceObjectSignature: 'sig-src',
});

describe('createPersistedResult', () => {
  it('补充追溯信息并声明单位', () => {
    const caseDefinition = makeCase();
    const persisted = makePersisted();
    expect(persisted.caseId).toBe(caseDefinition.id);
    expect(persisted.resultId).toBeTruthy();
    expect(persisted.units).toEqual({ length: 'mm', stress: 'MPa', force: 'N' });
    expect(persisted.inputSignature).toBe(computeCaseInputSignature(caseDefinition));
    expect(persisted.displacement).toHaveLength(12);
  });
});

describe('evaluateResultStatus', () => {
  it('输入一致时判定有效', () => {
    const caseDefinition = makeCase();
    const mesh = makeMesh();
    const persisted = makePersisted();
    expect(evaluateResultStatus(persisted, baseContext(caseDefinition, mesh))).toEqual({
      status: 'valid',
      reason: null,
    });
  });

  it('工况被删除判定为 missing', () => {
    const mesh = makeMesh();
    const evaluation = evaluateResultStatus(makePersisted(), baseContext(null, mesh));
    expect(evaluation.status).toBe('missing');
    expect(evaluation.reason).toContain('工况已被删除');
  });

  it('网格对象被删除判定为 missing', () => {
    const caseDefinition = makeCase();
    const evaluation = evaluateResultStatus(makePersisted(), baseContext(caseDefinition, null));
    expect(evaluation.status).toBe('missing');
    expect(evaluation.reason).toContain('网格对象已被删除');
  });

  it('重新网格化（节点数变化）判定为 stale', () => {
    const caseDefinition = makeCase();
    const mesh = makeMesh({ nodeCount: 8 });
    const evaluation = evaluateResultStatus(makePersisted(), baseContext(caseDefinition, mesh));
    expect(evaluation.status).toBe('stale');
    expect(evaluation.reason).toContain('网格已重新生成');
  });

  it('网格来源签名变化（网格重新生成）判定为 stale', () => {
    const caseDefinition = makeCase();
    const mesh = makeMesh({ sourceSignature: 'sig-b' });
    const evaluation = evaluateResultStatus(makePersisted(), baseContext(caseDefinition, mesh));
    expect(evaluation.status).toBe('stale');
  });

  it('源几何在求解后被修改判定为 stale', () => {
    const caseDefinition = makeCase();
    const mesh = makeMesh();
    const evaluation = evaluateResultStatus(makePersisted(), {
      ...baseContext(caseDefinition, mesh),
      currentSourceObjectSignature: 'sig-modified',
    });
    expect(evaluation.status).toBe('stale');
    expect(evaluation.reason).toContain('来源对象');
  });

  it('载荷或约束变化判定为 stale', () => {
    const mesh = makeMesh();
    const modified = makeCase({
      loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [2], components: [0, -500, 0] }],
    });
    const evaluation = evaluateResultStatus(makePersisted(), {
      case: modified,
      mesh,
      currentCaseInputSignature: computeCaseInputSignature(modified),
      currentSourceObjectSignature: 'sig-src',
    });
    expect(evaluation.status).toBe('stale');
    expect(evaluation.reason).toContain('约束、载荷');
  });

  it('数据长度不一致判定为 corrupt，并隔离而不影响其它判定', () => {
    const caseDefinition = makeCase();
    const mesh = makeMesh();
    const evaluation = evaluateResultStatus(
      makePersisted({ displacement: [0, 0, 0] }),
      baseContext(caseDefinition, mesh),
    );
    expect(evaluation.status).toBe('corrupt');
    expect(evaluation.reason).toContain('位移数据长度');
  });

  it('NaN / Infinity 数据判定为 corrupt', () => {
    const caseDefinition = makeCase();
    const mesh = makeMesh();
    const nanEvaluation = evaluateResultStatus(
      makePersisted({ vonMises: [1, 2, Number.NaN, 4] }),
      baseContext(caseDefinition, mesh),
    );
    expect(nanEvaluation.status).toBe('corrupt');

    const infinityEvaluation = evaluateResultStatus(
      makePersisted({ displacement: [Infinity, 0, 0, 0.1, 0, 0, 0, 0.2, 0, 0, 0, 0.3] }),
      baseContext(caseDefinition, mesh),
    );
    expect(infinityEvaluation.status).toBe('corrupt');
  });

  it('应力为 null 时不影响有效性', () => {
    const caseDefinition = makeCase();
    const mesh = makeMesh();
    const evaluation = evaluateResultStatus(
      makePersisted({ vonMises: null, maxVonMises: null, minVonMises: null }),
      baseContext(caseDefinition, mesh),
    );
    expect(evaluation.status).toBe('valid');
  });
});

describe('comparePersistedResults（历史对比）', () => {
  it('同网格结果给出极值差值', () => {
    const left = makePersisted();
    const right = makePersisted({
      resultId: 'result-2',
      solvedAt: '2026-12-20T09:00:00.000Z',
      maxDisplacement: { nodeIndex: 3, value: 0.6 },
      maxVonMises: { nodeIndex: 3, value: 8 },
      displacementMagnitude: [0, 0.2, 0.4, 0.6],
    });
    const comparison = comparePersistedResults(left, right);
    expect(comparison.sameGrid).toBe(true);
    expect(comparison.sameCase).toBe(true);
    expect(comparison.maxDisplacementDelta).toBeCloseTo(0.3, 10);
    expect(comparison.maxVonMisesDelta).toBeCloseTo(4, 10);
  });

  it('不同网格的结果明确标记 sameGrid=false，不能等价比较', () => {
    const left = makePersisted();
    const right = makePersisted({ meshSourceSignature: 'sig-b' });
    const comparison = comparePersistedResults(left, right);
    expect(comparison.sameGrid).toBe(false);
  });

  it('不同工况结果标记 sameCase=false', () => {
    const left = makePersisted();
    const right = makePersisted({ caseId: 'case-other' });
    expect(comparePersistedResults(left, right).sameCase).toBe(false);
  });

  it('summarizeResult 提取历史条目摘要', () => {
    const summary = summarizeResult(makePersisted());
    expect(summary.solverVersion).toBe('2.22');
    expect(summary.maxDisplacement).toBeCloseTo(0.3, 10);
    expect(summary.maxVonMises).toBeCloseTo(4, 10);
  });
});
