import { describe, expect, it } from 'vitest';
import {
  addFixedSupport,
  addForceLoad,
  addPressureLoad,
  createSimulationCase,
  describeBoundaryCondition,
  describeLoad,
  removeCaseItem,
} from '../../src/core/simulation/caseEditor';

describe('分析工况编辑纯函数', () => {
  it('新建工况引用网格且不包含任何约束与载荷', () => {
    const simulation = createSimulationCase('mesh-1');
    expect(simulation.meshObjectId).toBe('mesh-1');
    expect(simulation.boundaryConditions).toEqual([]);
    expect(simulation.loads).toEqual([]);
    expect(simulation.id).toMatch(/^case-/);
  });

  it('固定约束去重并排序面组，未选面组时不新增', () => {
    const base = createSimulationCase('mesh-1');
    const unchanged = addFixedSupport(base, []);
    expect(unchanged).toBe(base);

    const next = addFixedSupport(base, [9, 2, 9, 1]);
    expect(next.boundaryConditions).toHaveLength(1);
    expect(next.boundaryConditions[0]).toMatchObject({
      kind: 'fixed-support',
      faceGroupEntityTags: [1, 2, 9],
    });
  });

  it('集中力与压力校验数值，载荷带单位显示', () => {
    const base = createSimulationCase('mesh-1');
    expect(addForceLoad(base, [1], [0, Number.NaN, 0])).toBeNull();
    expect(addPressureLoad(base, [1], 0)).toBeNull();
    expect(addForceLoad(base, [], [0, 0, -1])).toBeNull();

    const withForce = addForceLoad(base, [1], [0, 0, -1000]);
    expect(withForce).not.toBeNull();
    expect(describeLoad(withForce!.loads[0])).toContain('N');

    const withPressure = addPressureLoad(base, [2], 1.5);
    expect(withPressure).not.toBeNull();
    expect(describeLoad(withPressure!.loads[0])).toContain('MPa');
  });

  it('删除约束或载荷只影响指定条目', () => {
    let simulation = addFixedSupport(createSimulationCase('mesh-1'), [1]);
    simulation = addPressureLoad(simulation, [2], 1)!;
    const supportId = simulation.boundaryConditions[0].id;

    const next = removeCaseItem(simulation, supportId);
    expect(next.boundaryConditions).toHaveLength(0);
    expect(next.loads).toHaveLength(1);
    expect(describeBoundaryCondition(simulation.boundaryConditions[0])).toContain('面组 1');
  });
});
