/**
 * 1.1.0 多工况核心纯函数测试：工况增删改查、复制、输入签名与容器操作。
 */

import { describe, expect, it } from 'vitest';
import {
  appendResultToState,
  computeCaseInputSignature,
  createEmptySimulationState,
  createSimulationCase,
  duplicateSimulationCase,
  findCaseInState,
  listCaseResults,
  removeCaseFromState,
  removeResultFromState,
  renameSimulationCase,
  resolveActiveCase,
  setActiveCaseInState,
  upsertCaseInState,
} from '../../src/core/simulation/caseEditor';
import { createPersistedResult } from '../../src/core/simulation/resultModel';
import type { SimulationCase } from '../../src/core/simulation/types';

function makeCase(name = '工况 A', overrides: Partial<SimulationCase> = {}): SimulationCase {
  return {
    ...createSimulationCase('mesh-1', name),
    boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
    loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [2], components: [0, -100, 0] }],
    ...overrides,
  };
}

function makePersisted(
  caseId: string,
  resultId = 'result-1',
  solvedAt = '2026-12-20T08:00:00.000Z',
) {
  return createPersistedResult(
    {
      meshObjectId: 'mesh-1',
      meshSourceSignature: 'sig-a',
      solverVersion: '2.22',
      solvedAt,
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
    { resultId, caseId, inputSignature: 'sig-input', sourceObjectSignature: 'sig-src' },
  );
}

describe('工况编辑纯函数（1.1.0）', () => {
  it('创建工况带唯一 ID 与时间戳', () => {
    const first = createSimulationCase('mesh-1');
    const second = createSimulationCase('mesh-1');
    expect(first.id).not.toBe(second.id);
    expect(first.createdAt).toBeTruthy();
    expect(first.modifiedAt).toBeTruthy();
    expect(first.boundaryConditions).toHaveLength(0);
    expect(first.loads).toHaveLength(0);
  });

  it('重命名拒绝空白名称', () => {
    const simulation = makeCase();
    expect(renameSimulationCase(simulation, '   ')).toBeNull();
    const renamed = renameSimulationCase(simulation, '  新名字  ');
    expect(renamed?.name).toBe('新名字');
    expect(renamed !== null && renamed.modifiedAt >= simulation.modifiedAt).toBe(true);
  });

  it('复制工况生成新 ID，名称加副本后缀，不共享约束与载荷 ID', () => {
    const source = makeCase('悬臂梁');
    const copy = duplicateSimulationCase(source);
    expect(copy.id).not.toBe(source.id);
    expect(copy.name).toBe('悬臂梁 副本');
    expect(copy.meshObjectId).toBe(source.meshObjectId);
    expect(copy.boundaryConditions).toHaveLength(1);
    expect(copy.boundaryConditions[0].id).not.toBe(source.boundaryConditions[0].id);
    expect(copy.loads[0].id).not.toBe(source.loads[0].id);
    // 除 ID 外载荷内容保持一致（复制件不共享编辑状态）。
    const { id: copiedLoadId, ...copiedLoad } = copy.loads[0];
    const { id: sourceLoadId, ...sourceLoad } = source.loads[0];
    expect(copiedLoadId).not.toBe(sourceLoadId);
    expect(copiedLoad).toEqual(sourceLoad);
  });

  it('输入签名对约束与载荷内容敏感，对名称与顺序不敏感', () => {
    const a = makeCase('名字一');
    const b = makeCase('名字二');
    expect(computeCaseInputSignature(a)).toBe(computeCaseInputSignature(b));

    const reordered = {
      ...a,
      boundaryConditions: [...a.boundaryConditions],
      loads: [...a.loads].reverse(),
    };
    expect(computeCaseInputSignature(reordered)).toBe(computeCaseInputSignature(a));

    const changedLoad = {
      ...a,
      loads: [
        {
          id: 'load-1',
          kind: 'force' as const,
          faceGroupEntityTags: [2],
          components: [0, -200, 0] as [number, number, number],
        },
      ],
    };
    expect(computeCaseInputSignature(changedLoad)).not.toBe(computeCaseInputSignature(a));

    const changedTags = {
      ...a,
      boundaryConditions: [
        { id: 'bc-1', kind: 'fixed-support' as const, faceGroupEntityTags: [3] },
      ],
    };
    expect(computeCaseInputSignature(changedTags)).not.toBe(computeCaseInputSignature(a));
  });
});

describe('SimulationState 容器操作（1.1.0）', () => {
  it('upsert 新建与更新，均激活该工况', () => {
    let state = createEmptySimulationState();
    const a = makeCase('A');
    state = upsertCaseInState(state, a);
    expect(state.cases).toHaveLength(1);
    expect(state.activeCaseId).toBe(a.id);

    const b = makeCase('B');
    state = upsertCaseInState(state, b);
    expect(state.cases).toHaveLength(2);
    expect(state.activeCaseId).toBe(b.id);

    const renamed = { ...a, name: 'A2' };
    state = upsertCaseInState(state, renamed);
    expect(state.cases).toHaveLength(2);
    expect(state.cases[0].name).toBe('A2');
    expect(state.activeCaseId).toBe(renamed.id);
  });

  it('激活工况失效时回退到第一个工况', () => {
    let state = createEmptySimulationState();
    const a = makeCase('A');
    const b = makeCase('B');
    state = upsertCaseInState(state, a);
    state = upsertCaseInState(state, b);
    state = setActiveCaseInState(state, a.id);
    expect(resolveActiveCase(state)?.id).toBe(a.id);

    // 手动构造失效 activeCaseId。
    expect(resolveActiveCase({ ...state, activeCaseId: 'ghost' })?.id).toBe(a.id);
    expect(findCaseInState(state, 'ghost')).toBeNull();
  });

  it('设置不存在的激活工况不改变容器', () => {
    const state = upsertCaseInState(createEmptySimulationState(), makeCase('A'));
    expect(setActiveCaseInState(state, 'ghost')).toBe(state);
  });

  it('删除工况时同时删除其结果，激活工况回退', () => {
    let state = upsertCaseInState(createEmptySimulationState(), makeCase('A'));
    const b = makeCase('B');
    state = upsertCaseInState(state, b);
    state = setActiveCaseInState(state, aId(state));
    state = appendResultToState(state, makePersisted(aId(state), 'r1'));
    state = appendResultToState(state, makePersisted(b.id, 'r2'));

    const outcome = removeCaseFromState(state, aId(state));
    expect(outcome.removedResultCount).toBe(1);
    expect(outcome.state.cases.map((item) => item.id)).toEqual([b.id]);
    expect(outcome.state.results.map((item) => item.resultId)).toEqual(['r2']);
    expect(outcome.state.activeCaseId).toBe(b.id);

    // 最后一个工况被删除后整个容器回到空（不含激活 ID）。
    const final = removeCaseFromState(outcome.state, b.id);
    expect(final.state.cases).toHaveLength(0);
    expect(final.state.results).toHaveLength(0);
    expect(final.state.activeCaseId).toBeUndefined();

    // 删除不存在的工况返回原容器。
    const noop = removeCaseFromState(state, 'ghost');
    expect(noop.removedCaseId).toBeNull();
    expect(noop.removedResultCount).toBe(0);
    expect(noop.state).toBe(state);
  });

  it('按工况列出结果并按求解时间从新到旧排序', () => {
    let state = upsertCaseInState(createEmptySimulationState(), makeCase('A'));
    const id = aId(state);
    state = appendResultToState(state, makePersisted(id, 'old', '2026-12-20T07:00:00.000Z'));
    state = appendResultToState(state, makePersisted(id, 'new', '2026-12-20T09:00:00.000Z'));
    state = appendResultToState(state, makePersisted('other', 'other', '2026-12-20T10:00:00.000Z'));
    const history = listCaseResults(state, id);
    expect(history.map((item) => item.resultId)).toEqual(['new', 'old']);
  });

  it('删除单条结果；ID 不存在时不修改容器', () => {
    let state = upsertCaseInState(createEmptySimulationState(), makeCase('A'));
    const id = aId(state);
    state = appendResultToState(state, makePersisted(id, 'r1'));
    const removed = removeResultFromState(state, 'r1');
    expect(removed.removed).toBe(true);
    expect(removed.state.results).toHaveLength(0);
    expect(removeResultFromState(state, 'ghost').removed).toBe(false);
  });
});

/** 取容器中第一个工况 ID 的辅助。 */
function aId(state: { cases: SimulationCase[] }): string {
  return state.cases[0]?.id ?? '';
}
