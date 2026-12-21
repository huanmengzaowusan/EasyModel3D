/**
 * 1.3 仿真容器校验测试：多工况合法性与损坏结果隔离。
 */

import { describe, expect, it } from 'vitest';
import { validateProjectFile } from '../../src/core/project/validator';
import { createSampleFileText } from '../helpers/projectFixtures';
import { createPersistedResult } from '../../src/core/simulation/resultModel';

/** 构造带仿真容器的工程文件文本。 */
function createSimulationFileText(simulation: unknown): string {
  const value = JSON.parse(createSampleFileText()) as Record<string, unknown>;
  const document = value['document'] as Record<string, unknown>;
  document['simulation'] = simulation;
  return JSON.stringify(value, null, 2);
}

function makeValidSimulation() {
  const caseDefinition = {
    id: 'case-1',
    name: '静力学工况',
    meshObjectId: 'body-1',
    boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
    loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [1], components: [0, -100, 0] }],
    createdAt: '2026-12-20T00:00:00.000Z',
    modifiedAt: '2026-12-20T00:00:00.000Z',
  };
  const persisted = createPersistedResult(
    {
      meshObjectId: 'body-1',
      meshSourceSignature: 'sig-1',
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
      caseId: 'case-1',
      inputSignature: 'sig-input',
      sourceObjectSignature: 'sig-src',
    },
  );
  return {
    caseDefinition,
    persisted,
    state: { activeCaseId: 'case-1', cases: [caseDefinition], results: [persisted] },
  };
}

describe('1.3 仿真容器校验', () => {
  it('合法的多工况容器与持久化结果通过校验', () => {
    const { state } = makeValidSimulation();
    const result = validateProjectFile(JSON.parse(createSimulationFileText(state)));
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });

  it('缺少 cases / results 数组时报错', () => {
    const result = validateProjectFile(JSON.parse(createSimulationFileText({ cases: [] })));
    expect(result.ok).toBe(false);
    expect(result.errors.some((message) => message.includes('simulation.results 必须是数组'))).toBe(
      true,
    );
  });

  it('工况缺少时间戳时报错（1.3 起要求）', () => {
    const { caseDefinition, state } = makeValidSimulation();
    const missing = { ...caseDefinition } as Record<string, unknown>;
    delete missing['createdAt'];
    const result = validateProjectFile(
      JSON.parse(createSimulationFileText({ ...state, cases: [missing] })),
    );
    expect(result.ok).toBe(false);
    expect(result.errors.some((message) => message.includes('createdAt'))).toBe(true);
  });

  it('工况 ID 重复时报错', () => {
    const { caseDefinition, state } = makeValidSimulation();
    const duplicate = { ...caseDefinition, name: '另一个工况' };
    const result = validateProjectFile(
      JSON.parse(createSimulationFileText({ ...state, cases: [caseDefinition, duplicate] })),
    );
    expect(result.ok).toBe(false);
    expect(result.errors.some((message) => message.includes('ID「case-1」重复'))).toBe(true);
  });

  it('激活工况悬空只警告（运行时回退第一个工况）', () => {
    const { state } = makeValidSimulation();
    const result = validateProjectFile(
      JSON.parse(createSimulationFileText({ ...state, activeCaseId: 'ghost' })),
    );
    expect(result.ok).toBe(true);
    expect(result.warnings.some((message) => message.includes('activeCaseId'))).toBe(true);
  });

  it('损坏的结果只产生警告，不阻断工程打开（隔离原则）', () => {
    const { state, persisted } = makeValidSimulation();
    const corrupted = { ...persisted, displacement: [0, 0, 0] };
    const result = validateProjectFile(
      JSON.parse(createSimulationFileText({ ...state, results: [persisted, corrupted] })),
    );
    expect(result.ok).toBe(true);
    expect(result.warnings.some((message) => message.includes('displacement 必须是长度为'))).toBe(
      true,
    );
    expect(result.warnings.some((message) => message.includes('按「已损坏」处理'))).toBe(true);
  });

  it('结果包含 NaN 时只警告隔离', () => {
    const { state, persisted } = makeValidSimulation();
    const corrupted = { ...persisted, vonMises: [1, Number.NaN, 3, 4] };
    const result = validateProjectFile(
      JSON.parse(createSimulationFileText({ ...state, results: [corrupted] })),
    );
    expect(result.ok).toBe(true);
    expect(result.warnings.some((message) => message.includes('vonMises'))).toBe(true);
  });

  it('结果引用不存在的工况时警告（运行时按已失效处理）', () => {
    const { state, persisted } = makeValidSimulation();
    const orphan = { ...persisted, resultId: 'result-2', caseId: 'case-gone' };
    const result = validateProjectFile(
      JSON.parse(createSimulationFileText({ ...state, results: [persisted, orphan] })),
    );
    expect(result.ok).toBe(true);
    expect(result.warnings.some((message) => message.includes('case-gone'))).toBe(true);
  });
});
