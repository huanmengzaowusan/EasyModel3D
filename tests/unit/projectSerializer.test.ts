import { describe, expect, it } from 'vitest';
import {
  parseProjectJson,
  serializeProjectFile,
  suggestFileName,
} from '../../src/core/project/serializer';
import { PROJECT_FILE_SCHEMA_VERSION } from '../../src/core/project/schema';
import { createSampleDocument } from '../helpers/projectFixtures';

describe('工程文件序列化', () => {
  it('输出包含 manifest 与 document 的合法 JSON', () => {
    const text = serializeProjectFile(createSampleDocument());
    const parsed = JSON.parse(text) as {
      manifest: { schemaVersion: string; application: string; format: string };
      document: { name: string; objects: unknown[] };
    };

    expect(parsed.manifest.schemaVersion).toBe(PROJECT_FILE_SCHEMA_VERSION);
    expect(parsed.manifest.application).toBe('EasyModel 3D');
    expect(parsed.manifest.format).toBe('em3d');
    expect(parsed.document.name).toBe('DemoPart');
    expect(parsed.document.objects).toHaveLength(1);
  });

  it('输出为深拷贝：保存后修改文档不会影响已生成的文件内容', () => {
    const document = createSampleDocument();
    const text = serializeProjectFile(document);

    document.objects[0].name = '改过的名字';
    document.objects.push(document.objects[0]);

    const parsed = JSON.parse(text) as { document: { objects: { name: string }[] } };
    expect(parsed.document.objects).toHaveLength(1);
    expect(parsed.document.objects[0].name).toBe('Block');
  });

  it('保留传入的创建时间与保存时间', () => {
    const text = serializeProjectFile(createSampleDocument(), {
      createdAt: '2026-01-01T00:00:00.000Z',
      modifiedAt: '2026-02-02T00:00:00.000Z',
    });
    const parsed = JSON.parse(text) as { manifest: { createdAt: string; modifiedAt: string } };

    expect(parsed.manifest.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(parsed.manifest.modifiedAt).toBe('2026-02-02T00:00:00.000Z');
  });

  it('解析合法 JSON', () => {
    const result = parseProjectJson('{"a":1}');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual({ a: 1 });
    }
  });

  it('拒绝损坏的 JSON 并给出明确错误', () => {
    const result = parseProjectJson('{ "a": ');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]).toContain('不是合法的 JSON');
    }
  });

  it('拒绝空文件', () => {
    const result = parseProjectJson('   ');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]).toContain('空文件');
    }
  });

  it('根据工程名推导文件名并补齐扩展名', () => {
    expect(suggestFileName('DemoPart')).toBe('DemoPart.em3d');
    expect(suggestFileName('DemoPart.em3d')).toBe('DemoPart.em3d');
  });

  it('把文件名中的非法字符替换为下划线', () => {
    expect(suggestFileName('a/b:c')).toBe('a_b_c.em3d');
  });
});
