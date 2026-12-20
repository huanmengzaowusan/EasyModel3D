import { describe, expect, it } from 'vitest';
import {
  compareVersions,
  detectSchemaVersion,
  migrateProjectFile,
} from '../../src/core/project/migrations';
import { PROJECT_FILE_SCHEMA_VERSION } from '../../src/core/project/schema';
import { createLegacyFlatFileText, createSampleFileText } from '../helpers/projectFixtures';

describe('工程文件版本迁移', () => {
  it('版本比较按数字分段进行', () => {
    expect(compareVersions('1.0', '1.0')).toBe(0);
    expect(compareVersions('0.9', '1.0')).toBe(-1);
    expect(compareVersions('1.10', '1.9')).toBe(1);
    expect(compareVersions('2.0', '1.99')).toBe(1);
  });

  it('版本探测优先读取 manifest', () => {
    expect(detectSchemaVersion(JSON.parse(createSampleFileText()))).toBe(
      PROJECT_FILE_SCHEMA_VERSION,
    );
  });

  it('版本探测可识别扁平文档', () => {
    expect(detectSchemaVersion(JSON.parse(createLegacyFlatFileText()))).toBe('0.9');
  });

  it('当前版本的文件不需要迁移', () => {
    const result = migrateProjectFile(JSON.parse(createSampleFileText()));
    expect(result.ok).toBe(true);
    expect(result.applied).toHaveLength(0);
    expect(result.file?.manifest.schemaVersion).toBe(PROJECT_FILE_SCHEMA_VERSION);
  });

  it('旧版本扁平文件被迁移到当前版本', () => {
    const result = migrateProjectFile(JSON.parse(createLegacyFlatFileText()));
    expect(result.ok).toBe(true);
    expect(result.applied).toEqual(['0.9 → 1.0', '1.0 → 1.1', '1.1 → 1.2', '1.2 → 1.3']);
    expect(result.file?.manifest.schemaVersion).toBe(PROJECT_FILE_SCHEMA_VERSION);
    expect(result.file?.document.name).toBe('DemoPart');
  });

  it('1.1 版本文件迁移到当前版本，仅推进版本号', () => {
    const value = JSON.parse(createSampleFileText()) as Record<string, unknown>;
    // 构造一份 v1.1 文件：把 manifest 与 document 的版本号降回 1.1。
    (value['manifest'] as Record<string, unknown>)['schemaVersion'] = '1.1';
    (value['document'] as Record<string, unknown>)['schemaVersion'] = '1.1';
    const result = migrateProjectFile(value);
    expect(result.ok).toBe(true);
    expect(result.applied).toEqual(['1.1 → 1.2', '1.2 → 1.3']);
    expect(result.file?.manifest.schemaVersion).toBe(PROJECT_FILE_SCHEMA_VERSION);
    expect(result.file?.document.schemaVersion).toBe(PROJECT_FILE_SCHEMA_VERSION);
  });

  it('未来版本给出明确提示而不是静默失败', () => {
    const value = JSON.parse(createSampleFileText()) as Record<string, unknown>;
    (value['manifest'] as Record<string, unknown>)['schemaVersion'] = '9.9';
    const result = migrateProjectFile(value);
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('高于当前应用支持');
  });

  it('缺少版本号时报错', () => {
    const result = migrateProjectFile({ document: {} });
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('无法识别工程文件版本');
  });
});
