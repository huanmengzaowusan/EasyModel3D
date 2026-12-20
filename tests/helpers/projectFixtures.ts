import { PROJECT_FILE_SCHEMA_VERSION } from '../../src/core/project/schema';
import type { ProjectDocument } from '../../src/core/types/document';

/** 构造一个包含长方体的工程文档。 */
export function createSampleDocument(): ProjectDocument {
  return {
    schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
    projectId: 'project-test',
    name: 'DemoPart',
    lengthUnit: 'mm',
    massUnit: 'kg',
    objects: [
      {
        id: 'body-1',
        name: 'Block',
        kind: 'primitive',
        primitiveType: 'box',
        parameters: { width: 100, height: 50, depth: 30 },
        transform: {
          position: [0, 0, 0],
          rotation: [0, 0, 0],
          scale: [1, 1, 1],
        },
        materialId: null,
        visible: true,
      },
    ],
  };
}

/** 构造合法的工程文件文本（manifest + document）。 */
export function createSampleFileText(): string {
  return JSON.stringify(
    {
      manifest: {
        format: 'em3d',
        application: 'EasyModel 3D',
        schemaVersion: PROJECT_FILE_SCHEMA_VERSION,
        createdAt: '2026-01-01T00:00:00.000Z',
        modifiedAt: '2026-01-01T00:00:00.000Z',
      },
      document: createSampleDocument(),
    },
    null,
    2,
  );
}

/** 构造阶段 5 之前设计稿中的扁平文档格式（v0.9）。 */
export function createLegacyFlatFileText(): string {
  return JSON.stringify(
    {
      ...createSampleDocument(),
      schemaVersion: '0.9',
    },
    null,
    2,
  );
}
