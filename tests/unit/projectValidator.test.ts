import { describe, expect, it } from 'vitest';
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
