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
