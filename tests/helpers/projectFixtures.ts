import { PROJECT_FILE_SCHEMA_VERSION } from '../../src/core/project/schema';
import type { ProjectDocument } from '../../src/core/types/document';
import { createTransform } from '../../src/core/types/document';
import type { MeshData } from '../../src/core/simulation/types';
import type { MeshModelObject } from '../../src/core/types/document';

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

/** 构造一份质量良好的最小网格数据（单个单位四面体 + 一个面组），供测试复用。 */
export function createSampleMeshData(overrides: Partial<MeshData> = {}): MeshData {
  return {
    sourceObjectId: 'body-1',
    sourceSignature: 'sig-1',
    settings: { elementSize: 5 },
    nodes: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    nodeCount: 4,
    tets: [0, 1, 2, 3],
    tetCount: 1,
    surfaceTriangles: [0, 1, 2],
    surfaceTriangleCount: 1,
    surfaceGroups: [{ entityTag: 1, triangleIndices: [0] }],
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

/** 构造一个携带网格数据的网格对象，供测试复用。 */
export function createSampleMeshObject(overrides: Partial<MeshModelObject> = {}): MeshModelObject {
  return {
    id: 'mesh-1',
    name: '网格',
    kind: 'mesh',
    transform: createTransform(),
    materialId: null,
    visible: true,
    mesh: createSampleMeshData(),
    parameters: {},
    ...overrides,
  };
}
