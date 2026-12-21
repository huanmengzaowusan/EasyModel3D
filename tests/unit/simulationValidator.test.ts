import { describe, expect, it } from 'vitest';
import type { MeshModelObject, PrimitiveModelObject } from '../../src/core/types/document';
import { createTransform } from '../../src/core/types/document';
import type {
  BoundaryCondition,
  Load,
  MeshData,
  SimulationCase,
} from '../../src/core/simulation/types';
import {
  isMeshStale,
  validateSimulation,
  type SimulationValidationInput,
} from '../../src/core/simulation/validator';

/** 构造一份质量良好的最小网格数据。 */
function makeMeshData(overrides: Partial<MeshData> = {}): MeshData {
  return {
    sourceObjectId: 'solid-1',
    sourceSignature: 'sig-a',
    settings: { elementSize: 5 },
    nodes: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10],
    nodeCount: 4,
    tets: [0, 1, 2, 3],
    tetCount: 1,
    surfaceTriangles: [0, 1, 2],
    surfaceTriangleCount: 1,
    surfaceGroups: [
      { entityTag: 1, triangleIndices: [0] },
      { entityTag: 2, triangleIndices: [] },
    ],
    quality: {
      tetCount: 1,
      nodeCount: 4,
      minVolume: 1 / 6,
      maxVolume: 1 / 6,
      negativeVolumeCount: 0,
      minAspectRatio: 1.2,
      maxAspectRatio: 1.5,
      meanAspectRatio: 1.35,
      meshVolume: 1 / 6,
    },
    generator: 'Gmsh test',
    ...overrides,
  };
}

function makeMeshObject(mesh: MeshData): MeshModelObject {
  return {
    id: 'mesh-1',
    name: '网格',
    kind: 'mesh',
    transform: createTransform(),
    materialId: null,
    visible: true,
    mesh,
    parameters: {},
  };
}

function makeSourceObject(materialId: string | null = 'mat-steel'): PrimitiveModelObject {
  return {
    id: 'solid-1',
    name: '长方体',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: createTransform(),
    materialId,
    visible: true,
  };
}

function makeSimulation(overrides: Partial<SimulationCase> = {}): SimulationCase {
  return {
    id: 'sim-1',
    name: '静力学分析',
    meshObjectId: 'mesh-1',
    boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
    loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [2], components: [0, -100, 0] }],
    createdAt: '2026-12-20T00:00:00.000Z',
    modifiedAt: '2026-12-20T00:00:00.000Z',
    ...overrides,
  };
}

function makeInput(overrides: Partial<SimulationValidationInput> = {}): SimulationValidationInput {
  const meshObject = makeMeshObject(makeMeshData());
  return {
    simulation: makeSimulation(),
    meshObject,
    sourceObject: makeSourceObject(),
    sourceSignature: 'sig-a',
    materialExists: true,
    materialHasDensity: true,
    ...overrides,
  };
}

describe('分析工况校验', () => {
  it('完整且合法的工况判定为就绪', () => {
    const result = validateSimulation(makeInput());
    expect(result.created).toBe(true);
    expect(result.ready).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });

  it('尚未创建工况时给出提示而非错误', () => {
    const result = validateSimulation(makeInput({ simulation: null }));
    expect(result.created).toBe(false);
    expect(result.ready).toBe(false);
    expect(result.issues[0].severity).toBe('warning');
  });

  it('网格对象不存在是致命错误', () => {
    const result = validateSimulation(makeInput({ meshObject: null }));
    expect(result.ready).toBe(false);
    expect(result.errors.some((issue) => issue.message.includes('网格对象不存在'))).toBe(true);
  });

  it('网格来源对象被删除是致命错误', () => {
    const meshObject = makeMeshObject(makeMeshData());
    const result = validateSimulation(makeInput({ meshObject, sourceObject: null }));
    expect(result.ready).toBe(false);
    expect(result.errors.some((issue) => issue.message.includes('已被删除'))).toBe(true);
  });

  it('源对象签名变化判定网格过期', () => {
    const meshObject = makeMeshObject(makeMeshData());
    expect(isMeshStale(meshObject, 'sig-a')).toBe(false);
    expect(isMeshStale(meshObject, 'sig-b')).toBe(true);
    expect(isMeshStale(meshObject, null)).toBe(true);

    const result = validateSimulation(makeInput({ sourceSignature: 'sig-b' }));
    expect(result.ready).toBe(false);
    expect(result.errors.some((issue) => issue.message.includes('过期'))).toBe(true);
  });

  it('负体积单元是致命错误', () => {
    const meshObject = makeMeshObject(
      makeMeshData({ quality: { ...makeMeshData().quality, negativeVolumeCount: 2 } }),
    );
    const result = validateSimulation(makeInput({ meshObject }));
    expect(result.ready).toBe(false);
    expect(result.errors.some((issue) => issue.message.includes('负体积'))).toBe(true);
  });

  it('缺少边界条件或载荷都是致命错误', () => {
    const withoutBc = makeInput({ simulation: makeSimulation({ boundaryConditions: [] }) });
    expect(validateSimulation(withoutBc).errors.some((i) => i.message.includes('固定约束'))).toBe(
      true,
    );

    const withoutLoad = makeInput({ simulation: makeSimulation({ loads: [] }) });
    expect(validateSimulation(withoutLoad).errors.some((i) => i.message.includes('载荷'))).toBe(
      true,
    );
  });

  it('引用不存在的面组是致命错误', () => {
    const simulation = makeSimulation({
      boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [99] }],
    });
    const result = validateSimulation(makeInput({ simulation }));
    expect(result.ready).toBe(false);
    expect(result.errors.some((issue) => issue.message.includes('面组不存在'))).toBe(true);
  });

  it('空面组列表的约束与载荷都是致命错误', () => {
    const simulation = makeSimulation({
      boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [] }],
      loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [], components: [1, 0, 0] }],
    });
    const result = validateSimulation(makeInput({ simulation }));
    expect(result.ready).toBe(false);
    expect(
      result.errors.filter((issue) => issue.message.includes('没有指定任何面组')),
    ).toHaveLength(2);
  });

  it('不支持的边界条件与载荷类型必须报错，不允许静默忽略', () => {
    const unknownBc = {
      id: 'bc-x',
      kind: 'thermal-xyz',
      faceGroupEntityTags: [1],
    } as unknown as BoundaryCondition;
    const unknownLoad = {
      id: 'load-x',
      kind: 'wind-load',
      faceGroupEntityTags: [1],
    } as unknown as Load;
    const simulation = makeSimulation({
      boundaryConditions: [unknownBc],
      loads: [unknownLoad],
    });
    const result = validateSimulation(makeInput({ simulation }));
    expect(result.ready).toBe(false);
    expect(result.errors.some((issue) => issue.message.includes('不支持的边界条件类型'))).toBe(
      true,
    );
    expect(result.errors.some((issue) => issue.message.includes('不支持的载荷类型'))).toBe(true);
  });

  it('零力与非正压力都是致命错误', () => {
    const zeroForce = makeInput({
      simulation: makeSimulation({
        loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [2], components: [0, 0, 0] }],
      }),
    });
    expect(validateSimulation(zeroForce).errors.some((i) => i.message.includes('全为 0'))).toBe(
      true,
    );

    const badPressure = makeInput({
      simulation: makeSimulation({
        loads: [{ id: 'load-2', kind: 'pressure', faceGroupEntityTags: [2], value: -5 }],
      }),
    });
    expect(validateSimulation(badPressure).errors.some((i) => i.message.includes('大于 0'))).toBe(
      true,
    );
  });

  it('材料缺失是致命错误，密度缺失是警告', () => {
    const noMaterial = makeInput({ sourceObject: makeSourceObject(null) });
    const noMaterialResult = validateSimulation(noMaterial);
    expect(noMaterialResult.ready).toBe(false);
    expect(noMaterialResult.errors.some((i) => i.message.includes('未分配材料'))).toBe(true);

    const missingMaterial = makeInput({ materialExists: false });
    const missingResult = validateSimulation(missingMaterial);
    expect(missingResult.ready).toBe(false);
    expect(missingResult.errors.some((i) => i.message.includes('都不存在'))).toBe(true);

    const noDensity = makeInput({ materialHasDensity: false });
    const noDensityResult = validateSimulation(noDensity);
    expect(noDensityResult.ready).toBe(true);
    expect(noDensityResult.warnings.some((i) => i.message.includes('密度'))).toBe(true);
  });

  it('长宽比过大只是警告，不阻断就绪', () => {
    const meshObject = makeMeshObject(
      makeMeshData({ quality: { ...makeMeshData().quality, maxAspectRatio: 42 } }),
    );
    const result = validateSimulation(makeInput({ meshObject }));
    expect(result.ready).toBe(true);
    expect(result.warnings.some((issue) => issue.message.includes('长宽比'))).toBe(true);
  });
});
