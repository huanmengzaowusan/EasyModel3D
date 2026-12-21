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

  it('含网格对象与分析工况的工程序列化后可无损往返（阶段 9）', () => {
    const document = createSampleDocument();
    document.objects.push({
      id: 'mesh-1',
      name: '网格',
      kind: 'mesh',
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
      mesh: {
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
      },
      parameters: {},
    });
    document.simulation = {
      activeCaseId: 'sim-1',
      cases: [
        {
          id: 'sim-1',
          name: '静力学分析',
          meshObjectId: 'mesh-1',
          boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
          loads: [
            { id: 'load-1', kind: 'force', faceGroupEntityTags: [1], components: [0, -100, 0] },
          ],
          createdAt: '2026-12-20T00:00:00.000Z',
          modifiedAt: '2026-12-20T00:00:00.000Z',
        },
      ],
      results: [],
    };

    const text = serializeProjectFile(document);
    const parsed = parseProjectJson(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) {
      throw new Error(parsed.errors.join('; '));
    }
    const reopened = JSON.parse(text) as unknown;
    const reopenedDocument = (reopened as { document: typeof document }).document;
    expect(reopenedDocument.objects[1].kind).toBe('mesh');
    expect(reopenedDocument.objects[1]).toEqual(document.objects[1]);
    expect(reopenedDocument.simulation).toEqual(document.simulation);
    expect(reopenedDocument.schemaVersion).toBe(PROJECT_FILE_SCHEMA_VERSION);
  });
});
