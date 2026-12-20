import { describe, expect, it } from 'vitest';
import { loadProjectFile } from '../../src/core/project';
import { createLegacyFlatFileText, createSampleFileText } from '../helpers/projectFixtures';

describe('工程文件载入', () => {
  it('合法文件载入出工程文档', () => {
    const result = loadProjectFile(createSampleFileText());
    expect(result.ok).toBe(true);
    expect(result.document?.name).toBe('DemoPart');
    expect(result.document?.objects).toHaveLength(1);
    expect(result.document?.objects[0].id).toBe('body-1');
  });

  it('损坏的文件给出错误且不返回文档', () => {
    const result = loadProjectFile('{ 不是 JSON');
    expect(result.ok).toBe(false);
    expect(result.document).toBeUndefined();
    expect(result.errors[0]).toContain('不是合法的 JSON');
  });

  it('缺少字段的文件给出错误且不返回文档', () => {
    const value = JSON.parse(createSampleFileText()) as Record<string, unknown>;
    delete (value['document'] as Record<string, unknown>)['objects'];
    const result = loadProjectFile(JSON.stringify(value));
    expect(result.ok).toBe(false);
    expect(result.document).toBeUndefined();
    expect(result.errors.join('；')).toContain('objects');
  });

  it('旧版本文件经迁移后载入成功', () => {
    const result = loadProjectFile(createLegacyFlatFileText());
    expect(result.ok).toBe(true);
    expect(result.applied).toEqual(['0.9 → 1.0', '1.0 → 1.1', '1.1 → 1.2', '1.2 → 1.3']);
    expect(result.document?.name).toBe('DemoPart');
  });

  it('未来版本文件拒绝载入', () => {
    const value = JSON.parse(createSampleFileText()) as Record<string, unknown>;
    (value['manifest'] as Record<string, unknown>)['schemaVersion'] = '2.0';
    const result = loadProjectFile(JSON.stringify(value));
    expect(result.ok).toBe(false);
    expect(result.document).toBeUndefined();
    expect(result.errors[0]).toContain('高于当前应用支持');
  });
});
