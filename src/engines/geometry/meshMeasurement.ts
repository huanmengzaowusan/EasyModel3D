/**
 * 三角网格实测（Three.js 适配层）。
 *
 * 用散度定理在显示网格上直接测量体积与表面积：
 * - 体积：V = Σ a · (b × c) / 6，对封闭且绕向一致的网格即为该多面体的体积；
 * - 表面积：所有三角形面积之和。
 *
 * 测量前把变换矩阵作用到顶点上，因此测得的就是视口中实际显示的形状。
 * 该结果用于量化三角网格离散误差，不作为精确实体属性。
 */

import * as THREE from 'three';

/** 网格测量结果。 */
export interface MeshMeasurement {
  /** 网格封闭体积（mm³）。 */
  volume: number;
  /** 网格表面积（mm²）。 */
  surfaceArea: number;
  /** 三角形数量。 */
  triangleCount: number;
  /** 顶点数量。 */
  vertexCount: number;
}

const EMPTY: MeshMeasurement = {
  volume: 0,
  surfaceArea: 0,
  triangleCount: 0,
  vertexCount: 0,
};

/**
 * 测量几何体的网格体积与表面积。
 *
 * matrix 可选：给出时先把变换作用到顶点上，再测量变换后的形状。
 */
export function measureGeometry(
  geometry: THREE.BufferGeometry,
  matrix?: THREE.Matrix4,
): MeshMeasurement {
  const position = geometry.getAttribute('position');
  if (!position || position.count < 3) {
    return { ...EMPTY, vertexCount: position ? position.count : 0 };
  }

  const index = geometry.getIndex();
  const vertexTotal = index ? index.count : position.count;
  const triangleCount = Math.floor(vertexTotal / 3);
  if (triangleCount === 0) {
    return { ...EMPTY, vertexCount: position.count };
  }

  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const bc = new THREE.Vector3();
  const cross = new THREE.Vector3();

  let surfaceArea = 0;
  let signedVolume = 0;

  for (let i = 0; i < triangleCount * 3; i += 3) {
    const i0 = index ? index.getX(i) : i;
    const i1 = index ? index.getX(i + 1) : i + 1;
    const i2 = index ? index.getX(i + 2) : i + 2;

    readVertex(position, i0, matrix, a);
    readVertex(position, i1, matrix, b);
    readVertex(position, i2, matrix, c);

    ab.subVectors(b, a);
    ac.subVectors(c, a);
    cross.crossVectors(ab, ac);
    surfaceArea += cross.length() * 0.5;

    // 有向体积：V = Σ a · (b × c) / 6
    bc.crossVectors(b, c);
    signedVolume += a.dot(bc) / 6;
  }

  return {
    // 取绝对值，兼容绕向相反的网格。
    volume: Math.abs(signedVolume),
    surfaceArea,
    triangleCount,
    vertexCount: position.count,
  };
}

/** 读取顶点并应用可选的变换矩阵。 */
function readVertex(
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  index: number,
  matrix: THREE.Matrix4 | undefined,
  target: THREE.Vector3,
): THREE.Vector3 {
  target.set(position.getX(index), position.getY(index), position.getZ(index));
  if (matrix) {
    target.applyMatrix4(matrix);
  }
  return target;
}
