/**
 * 草图显示几何（Three.js 适配层）。
 *
 * 草图是二维线框，这里把它展开成线段几何体：
 * - 直线：1 段；
 * - 矩形：4 段（按角点顺序围成闭环）；
 * - 圆：按固定分段数离散成多段折线。
 *
 * 坐标沿用草图平面的映射规则（与 core/sketch/profile.ts 一致），
 * 因此草图的显示位置与特征拉伸所使用的轮廓位置完全相同。
 */

import * as THREE from 'three';
import { mapSketchPoint } from '../../core/sketch/profile';
import type { SketchData, SketchEntity, SketchPlane } from '../../core/sketch/types';

/** 圆离散分段数。 */
export const SKETCH_CIRCLE_SEGMENTS = 64;

/** 把草图实体展开为世界坐标线段顶点（成对写入）。 */
function pushEntitySegments(
  target: number[],
  plane: SketchPlane,
  entity: SketchEntity,
): void {
  const push = (x: number, y: number): void => {
    const point = mapSketchPoint(plane, x, y);
    target.push(point[0], point[1], point[2]);
  };

  switch (entity.kind) {
    case 'line':
      push(entity.start.x, entity.start.y);
      push(entity.end.x, entity.end.y);
      break;
    case 'rectangle': {
      const { corner, width, height } = entity;
      const corners: Array<[number, number]> = [
        [corner.x, corner.y],
        [corner.x + width, corner.y],
        [corner.x + width, corner.y + height],
        [corner.x, corner.y + height],
      ];
      corners.forEach((point, index) => {
        push(point[0], point[1]);
        const next = corners[(index + 1) % corners.length];
        push(next[0], next[1]);
      });
      break;
    }
    case 'circle': {
      const { center, radius } = entity;
      for (let index = 0; index < SKETCH_CIRCLE_SEGMENTS; index += 1) {
        const start = (index / SKETCH_CIRCLE_SEGMENTS) * Math.PI * 2;
        const end = ((index + 1) / SKETCH_CIRCLE_SEGMENTS) * Math.PI * 2;
        push(center.x + radius * Math.cos(start), center.y + radius * Math.sin(start));
        push(center.x + radius * Math.cos(end), center.y + radius * Math.sin(end));
      }
      break;
    }
  }
}

/**
 * 生成草图的线框几何体。
 *
 * 草图为空时返回空几何体（合法状态，对应空白画布）。
 */
export function createSketchLineGeometry(sketch: SketchData): THREE.BufferGeometry {
  const positions: number[] = [];
  for (const entity of sketch.entities) {
    pushEntitySegments(positions, sketch.plane, entity);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}
