/**
 * 变换计算（核心领域层，纯函数）。
 *
 * 领域变换与视口保持一致：
 * - 旋转按 Three.js 的 XYZ 内旋顺序（先 Z，再 Y，最后 X）；
 * - 缩放先于旋转生效（矩阵为 R·S）。
 *
 * 几何内核的变换矩阵、轮廓点变换与视口显示共用这里的实现，
 * 避免三处各写一套而出现细微差异。
 */

import type { Transform3D, Vec3 } from '../types/document';

/** 3×3 线性矩阵。 */
export type Matrix3 = number[][];

/**
 * 合成变换的线性部分。
 *
 * 结果为 R·diag(sx, sy, sz)，与视口的对象矩阵一致。
 */
export function composeTransformMatrix(transform: Transform3D): Matrix3 {
  const toRad = Math.PI / 180;
  const rx = transform.rotation[0] * toRad;
  const ry = transform.rotation[1] * toRad;
  const rz = transform.rotation[2] * toRad;
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);

  // R = Rx · Ry · Rz
  const rotation: Matrix3 = [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];

  const scale = transform.scale.map((value) => Math.abs(value));
  return rotation.map((row) => [row[0] * scale[0], row[1] * scale[1], row[2] * scale[2]]);
}

/** 用变换矩阵作用于一个点。 */
export function applyMatrixToPoint(matrix: Matrix3, point: Vec3): Vec3 {
  return [
    matrix[0][0] * point[0] + matrix[0][1] * point[1] + matrix[0][2] * point[2],
    matrix[1][0] * point[0] + matrix[1][1] * point[1] + matrix[1][2] * point[2],
    matrix[2][0] * point[0] + matrix[2][1] * point[1] + matrix[2][2] * point[2],
  ];
}

/** 用变换作用于一个点（含平移）。 */
export function applyTransformToPoint(point: Vec3, transform: Transform3D): Vec3 {
  const matrix = composeTransformMatrix(transform);
  const rotated = applyMatrixToPoint(matrix, point);
  return [
    rotated[0] + transform.position[0],
    rotated[1] + transform.position[1],
    rotated[2] + transform.position[2],
  ];
}

/** 用变换作用于一个方向（忽略平移）。 */
export function applyTransformToDirection(direction: Vec3, transform: Transform3D): Vec3 {
  return applyMatrixToPoint(composeTransformMatrix(transform), direction);
}

/** 判断缩放是否各向同性（各轴绝对值相等）。 */
export function isUniformScale(scale: Vec3): boolean {
  const epsilon = 1e-9;
  const sx = Math.abs(scale[0]);
  const sy = Math.abs(scale[1]);
  const sz = Math.abs(scale[2]);
  return Math.abs(sx - sy) < epsilon && Math.abs(sy - sz) < epsilon;
}
