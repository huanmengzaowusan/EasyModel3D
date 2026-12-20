import { describe, expect, it } from 'vitest';
import {
  createMeshSurfaceGeometry,
  createMeshWireframeGeometry,
} from '../../src/engines/geometry/meshDisplayGeometry';
import { createSampleMeshData } from '../helpers/projectFixtures';

describe('有限元网格显示几何', () => {
  it('表面几何使用节点坐标与表面三角形索引', () => {
    const mesh = createSampleMeshData();
    const geometry = createMeshSurfaceGeometry(mesh);

    expect(geometry.getAttribute('position').count).toBe(mesh.nodeCount);
    expect(geometry.getIndex()?.array).toEqual(new Uint16Array([0, 1, 2]));
    geometry.dispose();
  });

  it('线框对共享边去重（两个共边三角形只有 5 条边）', () => {
    const mesh = createSampleMeshData({
      nodes: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0],
      nodeCount: 4,
      surfaceTriangles: [0, 1, 2, 1, 3, 2],
      surfaceTriangleCount: 2,
    });
    const geometry = createMeshWireframeGeometry(mesh);

    expect(geometry.getAttribute('position').count).toBe(10);
    geometry.dispose();
  });
});
