/**
 * 草图显示辅助（核心领域层，纯函数）。
 *
 * 草图编辑器需要把二维草图映射到画布坐标，并收集可参与约束的点。
 * 这些都是纯几何运算，放在领域层便于单元测试，
 * 界面组件只负责画布渲染与交互。
 */

import { createFixConstraint } from './solver';
import {
  createSketchConstraintId,
  type SketchConstraint,
  type SketchConstraintKind,
  type SketchData,
  type SketchEntity,
  type SketchPoint,
} from './types';

/** 草图内容的包围盒（草图坐标，mm）。 */
export interface SketchBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 画布视图盒（SVG 坐标，Y 轴向下）。 */
export interface SketchViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 草图中的一个可操作点。 */
export interface SketchPointHandle {
  /** 点引用字符串，例如 `line-1.start`。 */
  ref: string;
  entityId: string;
  pointKey: 'start' | 'end' | 'center' | 'corner';
  /** 点的当前坐标（草图坐标，mm）。 */
  point: SketchPoint;
}

/** 约束草稿的创建结果。 */
export type SketchConstraintDraft =
  | { ok: true; constraint: SketchConstraint }
  | { ok: false; error: string };

/** 计算草图内容的包围盒；空草图返回默认方形范围。 */
export function computeSketchBounds(sketch: SketchData): SketchBounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const include = (x: number, y: number): void => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };

  for (const entity of sketch.entities) {
    switch (entity.kind) {
      case 'line':
        include(entity.start.x, entity.start.y);
        include(entity.end.x, entity.end.y);
        break;
      case 'circle':
        include(entity.center.x - entity.radius, entity.center.y - entity.radius);
        include(entity.center.x + entity.radius, entity.center.y + entity.radius);
        break;
      case 'rectangle':
        include(entity.corner.x, entity.corner.y);
        include(entity.corner.x + entity.width, entity.corner.y + entity.height);
        break;
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: -10, minY: -10, maxX: 10, maxY: 10 };
  }
  return { minX, minY, maxX, maxY };
}

/**
 * 计算画布视图盒。
 *
 * SVG 的 Y 轴向下，而草图 Y 轴向上，因此视图框的 y 起点取 -maxY。
 */
export function buildSketchViewBox(bounds: SketchBounds, padding = 12): SketchViewBox {
  const width = Math.max(bounds.maxX - bounds.minX, 1);
  const height = Math.max(bounds.maxY - bounds.minY, 1);
  return {
    x: bounds.minX - padding,
    y: -(bounds.maxY + padding),
    width: width + padding * 2,
    height: height + padding * 2,
  };
}

/**
 * 把屏幕坐标转换为草图坐标。
 *
 * 依赖画布元素的实际显示矩形，因此在缩放画布时也能正确落点。
 */
export function clientToSketchPoint(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
  viewBox: SketchViewBox,
): SketchPoint {
  if (rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0 };
  }
  const svgX = viewBox.x + ((clientX - rect.left) / rect.width) * viewBox.width;
  const svgY = viewBox.y + ((clientY - rect.top) / rect.height) * viewBox.height;
  return { x: svgX, y: -svgY };
}

/**
 * 列出草图中可参与约束的点。
 *
 * 矩形只有左下角一个可约束点：求解器的矩形变量为角点坐标 + 宽高，
 * 另外三个角由宽高导出，不能单独作为约束变量。
 */
export function listSketchPoints(sketch: SketchData): SketchPointHandle[] {
  const handles: SketchPointHandle[] = [];
  for (const entity of sketch.entities) {
    if (entity.kind === 'line') {
      handles.push({
        ref: `${entity.id}.start`,
        entityId: entity.id,
        pointKey: 'start',
        point: { ...entity.start },
      });
      handles.push({
        ref: `${entity.id}.end`,
        entityId: entity.id,
        pointKey: 'end',
        point: { ...entity.end },
      });
      continue;
    }
    if (entity.kind === 'circle') {
      handles.push({
        ref: `${entity.id}.center`,
        entityId: entity.id,
        pointKey: 'center',
        point: { ...entity.center },
      });
      continue;
    }
    handles.push({
      ref: `${entity.id}.corner`,
      entityId: entity.id,
      pointKey: 'corner',
      point: { ...entity.corner },
    });
  }
  return handles;
}

/**
 * 根据当前选择生成约束草稿。
 *
 * 约束对参与对象的要求是确定的，参数不足时返回明确原因，
 * 界面据此提示用户，而不是创建一条无法求解的约束。
 */
export function createConstraintDraft(
  sketch: SketchData,
  kind: SketchConstraintKind,
  entities: string[],
  points: string[],
  value?: number,
): SketchConstraintDraft {
  const fail = (error: string): SketchConstraintDraft => ({ ok: false, error });

  const selectedEntities: SketchEntity[] = entities
    .map((id) => sketch.entities.find((entity) => entity.id === id))
    .filter((entity): entity is SketchEntity => entity !== undefined);

  const handles = listSketchPoints(sketch);
  const selectedPoints: SketchPointHandle[] = points
    .map((ref) => handles.find((handle) => handle.ref === ref))
    .filter((handle): handle is SketchPointHandle => handle !== undefined);

  const hasValue = typeof value === 'number' && Number.isFinite(value);
  const base: SketchConstraint = {
    id: createSketchConstraintId(),
    kind,
    entities: selectedEntities.map((entity) => entity.id),
  };

  switch (kind) {
    case 'coincident': {
      if (selectedPoints.length < 2) {
        return fail('重合约束需要选中两个点');
      }
      return {
        ok: true,
        constraint: {
          ...base,
          points: [selectedPoints[0].ref, selectedPoints[1].ref],
        },
      };
    }
    case 'distance': {
      if (selectedPoints.length < 2) {
        return fail('距离约束需要选中两个点');
      }
      if (!hasValue) {
        return fail('距离约束需要输入数值');
      }
      return {
        ok: true,
        constraint: {
          ...base,
          points: [selectedPoints[0].ref, selectedPoints[1].ref],
          value,
        },
      };
    }
    case 'radius':
    case 'diameter': {
      const circle = selectedEntities.find((entity) => entity.kind === 'circle');
      if (!circle) {
        return fail(`${kind === 'radius' ? '半径' : '直径'}约束需要选中一个圆`);
      }
      if (!hasValue) {
        return fail(`${kind === 'radius' ? '半径' : '直径'}约束需要输入数值`);
      }
      return { ok: true, constraint: { ...base, entities: [circle.id], value } };
    }
    case 'horizontal':
    case 'vertical': {
      const line = selectedEntities.find((entity) => entity.kind === 'line');
      if (!line) {
        return fail('该约束需要选中一条直线');
      }
      return { ok: true, constraint: { ...base, entities: [line.id] } };
    }
    case 'parallel':
    case 'perpendicular': {
      const lines = selectedEntities.filter((entity) => entity.kind === 'line');
      if (lines.length < 2) {
        return fail('该约束需要选中两条直线');
      }
      return { ok: true, constraint: { ...base, entities: [lines[0].id, lines[1].id] } };
    }
    case 'angle': {
      const lines = selectedEntities.filter((entity) => entity.kind === 'line');
      if (lines.length < 2) {
        return fail('角度约束需要选中两条直线');
      }
      if (!hasValue) {
        return fail('角度约束需要输入数值');
      }
      return { ok: true, constraint: { ...base, entities: [lines[0].id, lines[1].id], value } };
    }
    case 'equal': {
      const circles = selectedEntities.filter((entity) => entity.kind === 'circle');
      if (circles.length < 2) {
        return fail('相等约束需要选中两个圆');
      }
      return { ok: true, constraint: { ...base, entities: [circles[0].id, circles[1].id] } };
    }
    case 'fix': {
      const handle = selectedPoints[0];
      if (!handle) {
        return fail('固定约束需要选中一个点');
      }
      return {
        ok: true,
        constraint: createFixConstraint(handle.entityId, handle.pointKey, handle.point),
      };
    }
    case 'pointOnEntity': {
      const handle = selectedPoints[0];
      const circle = selectedEntities.find((entity) => entity.kind === 'circle');
      if (!handle) {
        return fail('点在线上约束需要选中一个点');
      }
      if (!circle) {
        return fail('点在线上约束需要选中一个圆');
      }
      return { ok: true, constraint: { ...base, entities: [circle.id], points: [handle.ref] } };
    }
    default: {
      const exhaustive: never = kind;
      return fail(`不支持的约束类型：${String(exhaustive)}`);
    }
  }
}
