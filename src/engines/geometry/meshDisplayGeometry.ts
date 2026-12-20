/**
 * 有限元网格的显示几何（阶段 9）。
 *
 * 只从 MeshData 构造 Three.js 几何，不修改工程数据：
 * - 面几何使用表面三角形，半透明显示以区分精确实体；
 * - 线框使用去重后的三角形边，避免同一条边重复绘制。
 *
 * 网格节点坐标是源对象的局部坐标，显示变换由模型图层统一套用。
 */

import * as THREE from 'three';
import type { MeshData } from '../../core/simulation/types';

/** 用表面三角形构造显示几何。 */
export function createMeshSurfaceGeometry(mesh: MeshData): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(mesh.nodes, 3));
  geometry.setIndex(mesh.surfaceTriangles);
  geometry.computeVertexNormals();
  return geometry;
}

/** 构造去重后的三角形边线框几何。 */
export function createMeshWireframeGeometry(mesh: MeshData): THREE.BufferGeometry {
  const edgeKeys = new Set<string>();
  const edges: [number, number][] = [];
  const triangles = mesh.surfaceTriangles;

  const addEdge = (a: number, b: number) => {
    if (a === b) {
      return;
    }
    const low = Math.min(a, b);
    const high = Math.max(a, b);
    const key = `${low}-${high}`;
    if (edgeKeys.has(key)) {
      return;
    }
    edgeKeys.add(key);
    edges.push([low, high]);
  };

  for (let base = 0; base + 2 < triangles.length; base += 3) {
    addEdge(triangles[base], triangles[base + 1]);
    addEdge(triangles[base + 1], triangles[base + 2]);
    addEdge(triangles[base + 2], triangles[base]);
  }

  const positions = new Float32Array(edges.length * 6);
  edges.forEach(([a, b], index) => {
    const offset = index * 6;
    positions[offset] = mesh.nodes[a * 3];
    positions[offset + 1] = mesh.nodes[a * 3 + 1];
    positions[offset + 2] = mesh.nodes[a * 3 + 2];
    positions[offset + 3] = mesh.nodes[b * 3];
    positions[offset + 4] = mesh.nodes[b * 3 + 1];
    positions[offset + 5] = mesh.nodes[b * 3 + 2];
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return geometry;
}
