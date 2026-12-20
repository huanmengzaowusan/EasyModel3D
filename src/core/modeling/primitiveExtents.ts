/**
 * 基础几何体的名义尺寸计算（纯函数，不依赖 Three.js）。
 *
 * 用于创建时的自动摆放与属性面板展示；
 * 视口显示用的真实几何体由 src/engines/geometry 负责构建。
 */

import type { ModelObject, PrimitiveParameters, PrimitiveType, Vec3 } from '../types/document';
import { isPrimitiveObject } from '../types/document';

/** 三个方向的半尺寸（mm）。 */
export interface PrimitiveExtents {
  half: Vec3;
}

/** 计算基础几何体的名义半尺寸。 */
export function computePrimitiveExtents(
  type: PrimitiveType,
  parameters: PrimitiveParameters,
): PrimitiveExtents {
  const record = parameters as unknown as Record<string, number>;
  switch (type) {
    case 'box':
      return { half: [record.width / 2, record.height / 2, record.depth / 2] };
    case 'sphere':
      return { half: [record.radius, record.radius, record.radius] };
    case 'cylinder':
      return { half: [record.radius, record.height / 2, record.radius] };
    case 'cone':
      return { half: [record.radius, record.height / 2, record.radius] };
    default: {
      const exhaustive: never = type;
      throw new Error(`未支持的几何体类型：${String(exhaustive)}`);
    }
  }
}

/** 新对象与已有对象之间保留的间距（mm）。 */
export const PLACEMENT_GAP = 20;

/**
 * 计算新对象的默认摆放位置。
 *
 * 规则：落在网格平面（XZ）上，沿 +X 方向依次排开，避免多个对象完全重叠；
 * 位置由已有对象的实际占位推导，结果确定且可复现。
 */
export function computeCascadePosition(
  existingObjects: ModelObject[],
  type: PrimitiveType,
  parameters: PrimitiveParameters,
): Vec3 {
  const half = computePrimitiveExtents(type, parameters).half;

  let rightEdge = 0;
  for (const object of existingObjects) {
    if (!isPrimitiveObject(object) || !object.visible) {
      continue;
    }
    const objectHalf = computePrimitiveExtents(object.primitiveType, object.parameters).half;
    rightEdge = Math.max(rightEdge, object.transform.position[0] + objectHalf[0]);
  }

  return [rightEdge + half[0] + PLACEMENT_GAP, half[1], 0];
}
