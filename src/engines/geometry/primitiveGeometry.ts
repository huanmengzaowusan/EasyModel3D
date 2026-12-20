/**
 * 显示用几何体构建（Three.js 适配层）。
 *
 * 说明：阶段 3 使用三角网格近似表达基础几何体，
 * 不是精确 B-rep 几何内核，体积与质量等精确计算需等到阶段 8 的内核接入。
 */

import * as THREE from 'three';
import type {
  BoxParameters,
  ConeParameters,
  CylinderParameters,
  PrimitiveParameters,
  PrimitiveType,
  SphereParameters,
} from '../../core/types/document';

/** 球体经向分段数。 */
export const SPHERE_WIDTH_SEGMENTS = 48;

/** 球体纬向分段数。 */
export const SPHERE_HEIGHT_SEGMENTS = 32;

/** 圆柱体与圆锥体的圆周分段数。 */
export const RADIAL_SEGMENTS = 48;

/**
 * 按类型与参数创建显示用几何体。
 *
 * 所有几何体以自身中心为原点，摆放位置由 transform.position 决定。
 */
export function createPrimitiveGeometry(
  type: PrimitiveType,
  parameters: PrimitiveParameters,
): THREE.BufferGeometry {
  switch (type) {
    case 'box': {
      const box = parameters as BoxParameters;
      return new THREE.BoxGeometry(box.width, box.height, box.depth);
    }
    case 'sphere': {
      const sphere = parameters as SphereParameters;
      return new THREE.SphereGeometry(sphere.radius, SPHERE_WIDTH_SEGMENTS, SPHERE_HEIGHT_SEGMENTS);
    }
    case 'cylinder': {
      const cylinder = parameters as CylinderParameters;
      return new THREE.CylinderGeometry(
        cylinder.radius,
        cylinder.radius,
        cylinder.height,
        RADIAL_SEGMENTS,
      );
    }
    case 'cone': {
      const cone = parameters as ConeParameters;
      return new THREE.ConeGeometry(cone.radius, cone.height, RADIAL_SEGMENTS);
    }
    default: {
      const exhaustive: never = type;
      throw new Error(`不支持的几何体类型：${String(exhaustive)}`);
    }
  }
}
