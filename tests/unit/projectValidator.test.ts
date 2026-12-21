import { describe, expect, it } from 'vitest';
import { PROJECT_FILE_SCHEMA_VERSION } from '../../src/core/project/schema';
import { validateProjectFile } from '../../src/core/project/validator';
import { createSampleFileText } from '../helpers/projectFixtures';

function parseSample(): Record<string, unknown> {
  return JSON.parse(createSampleFileText()) as Record<string, unknown>;
}

function documentOf(value: Record<string, unknown>): Record<string, unknown> {
  return value['document'] as Record<string, unknown>;
}

describe('工程文件校验', () => {
  it('合法文件通过校验', () => {
    const result = validateProjectFile(parseSample());
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('根节点不是对象时报错', () => {
    const result = validateProjectFile([1, 2, 3]);
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('根节点');
  });

  it('缺少 manifest 时报错', () => {
    const value = parseSample();
    delete value['manifest'];
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('manifest');
  });

  it('缺少 document 时报错', () => {
    const value = parseSample();
    delete value['document'];
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('document');
  });

  it('缺少 schemaVersion 时报错', () => {
    const value = parseSample();
    delete documentOf(value)['schemaVersion'];
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('schemaVersion');
  });

  it('未知单位时报错', () => {
    const value = parseSample();
    documentOf(value)['lengthUnit'] = 'inch';
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('lengthUnit');
  });

  it('对象 ID 重复时报错', () => {
    const value = parseSample();
    const document = documentOf(value);
    const objects = document['objects'] as Record<string, unknown>[];
    objects.push({ ...objects[0] });
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('重复');
  });

  it('缺少几何参数时报错', () => {
    const value = parseSample();
    const document = documentOf(value);
    const objects = document['objects'] as Record<string, unknown>[];
    objects[0]['parameters'] = { width: 100 };
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('高度');
  });

  it('几何参数越界时报错', () => {
    const value = parseSample();
    const document = documentOf(value);
    const objects = document['objects'] as Record<string, unknown>[];
    (objects[0]['parameters'] as Record<string, number>)['width'] = -5;
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('宽度');
  });

  it('变换包含非有限数字时报错', () => {
    const value = parseSample();
    const document = documentOf(value);
    const objects = document['objects'] as Record<string, unknown>[];
    (objects[0]['transform'] as Record<string, unknown>)['position'] = [0, Number.NaN, 0];
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('有限数字');
  });

  it('visible 不是布尔值时报错', () => {
    const value = parseSample();
    const document = documentOf(value);
    const objects = document['objects'] as Record<string, unknown>[];
    objects[0]['visible'] = 'yes';
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('visible');
  });

  it('未知的对象类型时报错', () => {
    const value = parseSample();
    const document = documentOf(value);
    const objects = document['objects'] as Record<string, unknown>[];
    objects[0]['kind'] = 'point-cloud';
    const result = validateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('kind');
  });

  it('格式标识不一致时给出警告但不算错误', () => {
    const value = parseSample();
    (value['manifest'] as Record<string, unknown>)['format'] = 'step';
    const result = validateProjectFile(value);
    expect(result.ok).toBe(true);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});

describe('阶段 8 的草图 / 特征 / 实体校验', () => {
  const base = {
    name: '对象',
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };

  function validate(objects: unknown[]): { ok: boolean; errors: string[]; warnings: string[] } {
    return validateProjectFile({
      manifest: { format: 'em3d', schemaVersion: PROJECT_FILE_SCHEMA_VERSION },
      document: {
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
        projectId: 'project-test',
        name: 'Demo',
        lengthUnit: 'mm',
        massUnit: 'kg',
        objects,
      },
    });
  }

  it('合法的草图对象通过校验', () => {
    const result = validate([
      {
        ...base,
        id: 'sketch-1',
        kind: 'sketch',
        sketch: {
          plane: 'xy',
          entities: [
            { id: 'r1', kind: 'rectangle', corner: { x: 0, y: 0 }, width: 10, height: 20 },
          ],
          constraints: [],
        },
        parameters: {},
      },
    ]);
    expect(result.ok).toBe(true);
  });

  it('草图几何非法时给出明确错误', () => {
    const result = validate([
      {
        ...base,
        id: 'sketch-1',
        kind: 'sketch',
        sketch: {
          plane: 'xy',
          entities: [{ id: 'r1', kind: 'rectangle', corner: { x: 0, y: 0 }, width: 0, height: 20 }],
          constraints: [],
        },
        parameters: {},
      },
    ]);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('width');
  });

  it('特征缺少草图引用时给出错误', () => {
    const result = validate([
      {
        ...base,
        id: 'feature-1',
        kind: 'feature',
        feature: { type: 'extrude' },
        parameters: { distance: 10 },
      },
    ]);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('sketchId');
  });

  it('实体来源非法时给出错误', () => {
    const result = validate([
      {
        ...base,
        id: 'solid-1',
        kind: 'solid',
        solid: { type: 'unknown' },
        parameters: {},
      },
    ]);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('solid.type');
  });

  it('引用的来源对象缺失时给出警告而不是阻断打开', () => {
    const result = validate([
      {
        ...base,
        id: 'feature-1',
        kind: 'feature',
        feature: { type: 'extrude', sketchId: 'missing' },
        parameters: { distance: 10 },
      },
    ]);
    expect(result.ok).toBe(true);
    expect(result.warnings.join('；')).toContain('引用的草图');
  });
});

describe('阶段 9 的网格与分析工况校验', () => {
  const base = {
    name: '对象',
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };

  const meshData = {
    sourceObjectId: 'body-1',
    sourceSignature: 'sig-1',
    settings: { elementSize: 5 },
    nodes: [0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 10],
    nodeCount: 4,
    tets: [0, 1, 2, 3],
    tetCount: 1,
    surfaceTriangles: [0, 1, 2],
    surfaceTriangleCount: 1,
    surfaceGroups: [{ entityTag: 1, triangleIndices: [0] }],
    quality: {
      tetCount: 1,
      nodeCount: 4,
      minVolume: 0.1,
      maxVolume: 0.1,
      negativeVolumeCount: 0,
      minAspectRatio: 1.2,
      maxAspectRatio: 1.2,
      meanAspectRatio: 1.2,
      meshVolume: 0.1,
    },
    generator: 'Gmsh 4.13.1',
  };

  function validateObjectEntry(objects: unknown[], simulation?: unknown) {
    // 1.3 起仿真状态是多工况容器；测试里传入的旧单工况自动包装为 cases[0]。
    let simulationState = simulation;
    if (
      simulationState !== undefined &&
      simulationState !== null &&
      typeof simulationState === 'object' &&
      !Array.isArray(simulationState)
    ) {
      const record = simulationState as Record<string, unknown>;
      if (!('cases' in record)) {
        simulationState = {
          activeCaseId: record['id'],
          cases: [
            {
              ...record,
              createdAt: '2026-12-20T00:00:00.000Z',
              modifiedAt: '2026-12-20T00:00:00.000Z',
            },
          ],
          results: [],
        };
      }
    }
    return validateProjectFile({
      manifest: { format: 'em3d', schemaVersion: PROJECT_FILE_SCHEMA_VERSION },
      document: {
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
        projectId: 'project-test',
        name: 'Demo',
        lengthUnit: 'mm',
        massUnit: 'kg',
        objects,
        ...(simulationState !== undefined ? { simulation: simulationState } : {}),
      },
    });
  }

  function makeMeshObject(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return {
      ...base,
      id: 'mesh-1',
      kind: 'mesh',
      mesh: meshData,
      parameters: {},
      ...overrides,
    };
  }

  it('合法的网格对象通过校验', () => {
    const result = validateObjectEntry([
      {
        ...base,
        id: 'body-1',
        kind: 'primitive',
        primitiveType: 'box',
        parameters: { width: 10, height: 10, depth: 10 },
      },
      makeMeshObject(),
    ]);
    expect(result.ok).toBe(true);
  });

  it('网格计数与数组长度不一致时报错', () => {
    const result = validateObjectEntry([makeMeshObject({ mesh: { ...meshData, nodeCount: 9 } })]);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('nodeCount');
  });

  it('网格索引越界时报错', () => {
    const result = validateObjectEntry([
      makeMeshObject({ mesh: { ...meshData, tets: [0, 1, 2, 99] } }),
    ]);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('mesh.tets');
  });

  it('网格设置与质量字段非法时报错', () => {
    const badSettings = { ...meshData, settings: { elementSize: -1 } };
    const resultA = validateObjectEntry([makeMeshObject({ mesh: badSettings })]);
    expect(resultA.ok).toBe(false);
    expect(resultA.errors.join('；')).toContain('elementSize');

    const badQuality = { ...meshData, quality: { ...meshData.quality, meshVolume: 'NaN' } };
    const resultB = validateObjectEntry([makeMeshObject({ mesh: badQuality })]);
    expect(resultB.ok).toBe(false);
    expect(resultB.errors.join('；')).toContain('quality');
  });

  it('面组实体 tag 重复时报错', () => {
    const badGroups = {
      ...meshData,
      surfaceGroups: [
        { entityTag: 1, triangleIndices: [0] },
        { entityTag: 1, triangleIndices: [] },
      ],
    };
    const result = validateObjectEntry([makeMeshObject({ mesh: badGroups })]);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('重复');
  });

  it('网格来源对象缺失时给出警告而不是阻断打开', () => {
    const result = validateObjectEntry([makeMeshObject()]);
    expect(result.ok).toBe(true);
    expect(result.warnings.join('；')).toContain('网格来源对象');
  });

  it('合法的分析工况通过校验', () => {
    const simulation = {
      id: 'sim-1',
      name: '静力学分析',
      meshObjectId: 'mesh-1',
      boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
      loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [1], components: [0, -100, 0] }],
    };
    const result = validateObjectEntry(
      [
        {
          ...base,
          id: 'body-1',
          kind: 'primitive',
          primitiveType: 'box',
          parameters: { width: 10, height: 10, depth: 10 },
        },
        makeMeshObject(),
      ],
      simulation,
    );
    expect(result.ok).toBe(true);
    expect(result.warnings).toHaveLength(0);
  });

  it('不支持的边界条件与载荷类型报错，不静默忽略', () => {
    const simulation = {
      id: 'sim-1',
      name: '静力学分析',
      meshObjectId: 'mesh-1',
      boundaryConditions: [{ id: 'bc-1', kind: 'mystery', faceGroupEntityTags: [1] }],
      loads: [{ id: 'load-1', kind: 'magic', faceGroupEntityTags: [1] }],
    };
    const result = validateObjectEntry([makeMeshObject()], simulation);
    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('不受支持');
  });

  it('压力载荷非正值与力分量缺失时报错', () => {
    const simulation = {
      id: 'sim-1',
      name: '静力学分析',
      meshObjectId: 'mesh-1',
      boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
      loads: [
        { id: 'load-1', kind: 'pressure', faceGroupEntityTags: [1], value: 0 },
        { id: 'load-2', kind: 'force', faceGroupEntityTags: [1], components: [1, 2] },
      ],
    };
    const result = validateObjectEntry([makeMeshObject()], simulation);
    expect(result.ok).toBe(false);
    const joined = result.errors.join('；');
    expect(joined).toContain('pressure.value');
    expect(joined).toContain('components');
  });

  it('工况引用不存在的网格对象时给出警告', () => {
    const simulation = {
      id: 'sim-1',
      name: '静力学分析',
      meshObjectId: 'mesh-missing',
      boundaryConditions: [],
      loads: [],
    };
    const result = validateObjectEntry([makeMeshObject()], simulation);
    expect(result.ok).toBe(true);
    expect(result.warnings.join('；')).toContain('网格对象「mesh-missing」不存在');
  });
});
