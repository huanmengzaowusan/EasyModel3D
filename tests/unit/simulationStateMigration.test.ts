/**
 * 1.2 → 1.3 工程文件迁移测试：单工况包装为多工况容器，结果持久化字段随版本演进。
 */

import { describe, expect, it } from 'vitest';
import { migrateProjectFile } from '../../src/core/project/migrations';
import {
  PROJECT_FILE_SCHEMA_VERSION,
  PROJECT_FILE_SCHEMA_VERSION_1_2,
} from '../../src/core/project/schema';
import { loadProjectFile } from '../../src/core/project';
import { createSampleFileText } from '../helpers/projectFixtures';

/** 构造一份 v1.2（单工况）工程文件：在样例上降版本并写入旧 simulation。 */
function createV12FileText(withSimulation: boolean): string {
  const value = JSON.parse(createSampleFileText()) as Record<string, unknown>;
  const document = value['document'] as Record<string, unknown>;
  const manifest = value['manifest'] as Record<string, unknown>;
  manifest['schemaVersion'] = PROJECT_FILE_SCHEMA_VERSION_1_2;
  document['schemaVersion'] = PROJECT_FILE_SCHEMA_VERSION_1_2;
  if (withSimulation) {
    document['simulation'] = {
      id: 'case-legacy',
      name: '静力学工况 1',
      meshObjectId: 'body-1',
      boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
      loads: [{ id: 'load-1', kind: 'force', faceGroupEntityTags: [1], components: [0, -100, 0] }],
    };
  }
  return JSON.stringify(value, null, 2);
}

describe('1.2 → 1.3 迁移（多工况容器）', () => {
  it('带单工况的 1.2 文件迁移为 cases[0] 并保持激活', () => {
    const result = migrateProjectFile(JSON.parse(createV12FileText(true)));
    expect(result.ok).toBe(true);
    expect(result.applied).toEqual(['1.2 → 1.3']);
    expect(result.file?.manifest.schemaVersion).toBe(PROJECT_FILE_SCHEMA_VERSION);

    const document = result.file?.document as unknown as Record<string, unknown>;
    expect(document.schemaVersion).toBe(PROJECT_FILE_SCHEMA_VERSION);
    const simulation = document['simulation'] as Record<string, unknown>;
    expect(simulation['activeCaseId']).toBe('case-legacy');
    const cases = simulation['cases'] as Array<Record<string, unknown>>;
    expect(cases).toHaveLength(1);
    expect(cases[0]['id']).toBe('case-legacy');
    expect(cases[0]['name']).toBe('静力学工况 1');
    // 旧工况没有时间戳，迁移时补齐。
    expect(typeof cases[0]['createdAt']).toBe('string');
    expect(typeof cases[0]['modifiedAt']).toBe('string');
    expect(simulation['results']).toEqual([]);
  });

  it('没有工况的 1.2 文件迁移后仍没有仿真状态（可正常打开）', () => {
    const result = migrateProjectFile(JSON.parse(createV12FileText(false)));
    expect(result.ok).toBe(true);
    const document = result.file?.document as unknown as Record<string, unknown>;
    expect(document['simulation']).toBeUndefined();
  });

  it('迁移后的 1.2 文件能通过完整打开流程（解析 + 迁移 + 校验）', () => {
    const loaded = loadProjectFile(createV12FileText(true));
    expect(loaded.ok).toBe(true);
    expect(loaded.applied).toContain('1.2 → 1.3');
    const simulation = loaded.document?.simulation;
    expect(simulation?.cases).toHaveLength(1);
    expect(simulation?.cases[0]?.meshObjectId).toBe('body-1');
  });

  it('1.3 文件往返保存与重新载入数据一致', () => {
    const loaded = loadProjectFile(createV12FileText(true));
    expect(loaded.ok).toBe(true);
    const document = loaded.document!;
    // 序列化后再次载入，工况数据不丢。
    const text = JSON.stringify({
      manifest: {
        format: 'em3d',
        application: 'EasyModel 3D',
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
        createdAt: '2026-01-01T00:00:00.000Z',
        modifiedAt: '2026-01-02T00:00:00.000Z',
      },
      document,
    });
    const reloaded = loadProjectFile(text);
    expect(reloaded.ok).toBe(true);
    expect(reloaded.applied).toHaveLength(0);
    expect(reloaded.document?.simulation?.cases[0]?.id).toBe('case-legacy');
    expect(reloaded.document?.simulation?.activeCaseId).toBe('case-legacy');
  });
});
