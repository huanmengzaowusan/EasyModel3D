import { describe, expect, it } from 'vitest';
import { buildSolverInput } from '../../src/core/simulation/inpWriter';
import { toCalculixDensity } from '../../src/core/simulation/solverTypes';
import type { SimulationCase } from '../../src/core/simulation/types';
import type { SolverMaterial } from '../../src/core/simulation/solverTypes';
import { createCantileverMesh } from '../helpers/cantileverMesh';

const material: SolverMaterial = {
  id: 'steel-q235',
  name: '碳素结构钢',
  elasticModulus: 210000,
  poissonRatio: 0.3,
  densityTonsPerMm3: toCalculixDensity(7.85),
  source: 'GB/T 700-2006',
};

function makeCase(overrides: Partial<SimulationCase> = {}): SimulationCase {
  return {
    id: 'case-1',
    name: '悬臂梁',
    meshObjectId: 'mesh-1',
    boundaryConditions: [{ id: 'fix-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
    loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [2], components: [0, -1000, 0] }],
    createdAt: '2026-12-20T00:00:00.000Z',
    modifiedAt: '2026-12-20T00:00:00.000Z',
    ...overrides,
  };
}

describe('buildSolverInput', () => {
  const mesh = createCantileverMesh({ length: 20, width: 4, height: 4, nx: 2, ny: 2, nz: 2 });

  it('生成真实 CalculiX 线性静力学输入卡片', () => {
    const result = buildSolverInput({ mesh, simulation: makeCase(), material });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.nodeCount).toBe(mesh.nodeCount);
    expect(result.value.elementCount).toBe(mesh.tetCount);
    expect(result.value.fixedNodeCount).toBe(9);
    expect(result.value.loadedNodeCount).toBe(9);

    const { inpText } = result.value;
    expect(inpText).toContain('*NODE, NSET=NALL');
    expect(inpText).toContain('*ELEMENT, TYPE=C3D4, ELSET=EALL');
    expect(inpText).toContain('*MATERIAL, NAME=EM3DMAT');
    expect(inpText).toContain('*ELASTIC\n210000, 0.3');
    expect(inpText).toContain('*DENSITY\n7.85e-9');
    expect(inpText).toContain('*BOUNDARY\nNFIXED, 1, 3, 0.0');
    // 回归：CalculiX 节点编号从 1 开始，节点集里不能出现 0。
    const nset = inpText.split('*NSET, NSET=NFIXED\n')[1].split('*MATERIAL')[0];
    const fixedIds = nset
      .split(/[\s,]+/)
      .filter((token) => token !== '')
      .map(Number);
    expect(fixedIds.every((id) => id >= 1 && id <= mesh.nodeCount)).toBe(true);
    expect(fixedIds).not.toContain(0);
    expect(inpText).toContain('*STATIC');
    expect(inpText).toContain('*NODE FILE\nU');
    expect(inpText).toContain('*EL FILE\nS');
    expect(inpText).toContain('*END STEP');

    const cloadLines = inpText.split('\n').filter((line) => {
      const parts = line.split(', ');
      return parts.length === 3 && /^\d+$/.test(parts[0]) && /^[123]$/.test(parts[1]);
    });
    const totalY = cloadLines.reduce((sum, line) => sum + Number(line.split(', ')[2]), 0);
    expect(totalY).toBeCloseTo(-1000, 6);
  });

  it('压力载荷按面积换算为节点力，方向压入自由端面', () => {
    const result = buildSolverInput({
      mesh,
      simulation: makeCase({
        loads: [{ id: 'p-1', kind: 'pressure', faceGroupEntityTags: [2], value: 1 }],
      }),
      material,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // 自由端面积 4×4 = 16 mm²，1 MPa → 合力 16 N，方向沿 -X。
    expect(result.value.loads[0].totalForce[0]).toBeCloseTo(-16, 6);
    expect(Math.hypot(...result.value.loads[0].totalForce)).toBeCloseTo(16, 6);
  });

  it('未知面组与冲突的约束/载荷都会报错而不是静默忽略', () => {
    expect(
      buildSolverInput({
        mesh,
        simulation: makeCase({
          loads: [{ id: 'bad', kind: 'force', faceGroupEntityTags: [999], components: [1, 0, 0] }],
        }),
        material,
      }).ok,
    ).toBe(false);

    expect(
      buildSolverInput({
        mesh,
        simulation: makeCase({
          loads: [{ id: 'same', kind: 'force', faceGroupEntityTags: [1], components: [0, -10, 0] }],
        }),
        material,
      }).ok,
    ).toBe(false);
  });

  it('翻转单元与非法材料参数阻断输入生成', () => {
    const badMesh = { ...mesh, quality: { ...mesh.quality, negativeVolumeCount: 1 } };
    expect(buildSolverInput({ mesh: badMesh, simulation: makeCase(), material }).ok).toBe(false);
    expect(
      buildSolverInput({
        mesh,
        simulation: makeCase(),
        material: { ...material, poissonRatio: 0.6 },
      }).ok,
    ).toBe(false);
  });
});
