/**
 * B-rep 显示网格转换（Three.js 适配层）。
 *
 * 几何内核给出与渲染引擎无关的三角网格数据，
 * 本模块负责把它转成 Three.js 几何体，
 * 因此渲染引擎不需要知道任何内核细节。
 */

import * as THREE from 'three';
import type { KernelMeshData } from '../kernel/types';

/**
 * 把内核网格数据转换为 Three.js 几何体。
 *
 * 顶点已经按位置焊接过，法线由内核给出，
 * 因此这里只做数据搬运，不再重复计算。
 */
export function createBrepGeometry(mesh: KernelMeshData): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}
