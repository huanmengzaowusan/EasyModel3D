/**
 * 草图数据模型（核心领域层，纯类型与纯函数）。
 *
 * 草图是二维几何 + 约束的组合：
 * - 几何实体描述「画了什么」：直线、圆、矩形；
 * - 约束描述「应该满足什么关系」：重合、水平、垂直、距离、半径等。
 *
 * 草图坐标系：以草图平面为 XY 平面，单位 mm，原点位于工程原点。
 * 草图本身不含三维位置，位置由所属对象的 transform 决定。
 */

import { createId } from '../types/document';

/** 草图所在平面。 */
export type SketchPlane = 'xy' | 'xz' | 'yz';

/** 草图平面坐标（mm）。 */
export interface SketchPoint {
  x: number;
  y: number;
}

/** 直线实体。 */
export interface SketchLine {
  id: string;
  kind: 'line';
  start: SketchPoint;
  end: SketchPoint;
}

/** 圆实体。 */
export interface SketchCircle {
  id: string;
  kind: 'circle';
  center: SketchPoint;
  radius: number;
}

/** 矩形实体：以左下角角点 + 宽高定义。 */
export interface SketchRectangle {
  id: string;
  kind: 'rectangle';
  corner: SketchPoint;
  width: number;
  height: number;
}

export type SketchEntity = SketchLine | SketchCircle | SketchRectangle;

export type SketchEntityKind = SketchEntity['kind'];

/** 约束类型。 */
export type SketchConstraintKind =
  | 'coincident'
  | 'horizontal'
  | 'vertical'
  | 'parallel'
  | 'perpendicular'
  | 'equal'
  | 'distance'
  | 'radius'
  | 'diameter'
  | 'angle'
  | 'fix'
  | 'pointOnEntity';

/**
 * 约束。
 *
 * - `entities`：参与约束的实体 ID 列表；
 * - `points`：参与约束的点引用，格式为 `实体ID.端点`，例如 `line-1.start`；
 * - `value`：数值型约束的取值（距离 mm / 半径 mm / 角度 °）。
 */
export interface SketchConstraint {
  id: string;
  kind: SketchConstraintKind;
  entities: string[];
  points?: string[];
  value?: number;
  /** 参考尺寸：参与显示但不参与求解。 */
  reference?: boolean;
  /** 已禁用：保留在草图中但不参与求解。 */
  disabled?: boolean;
}

/** 约束的展示名称。 */
export const SKETCH_CONSTRAINT_LABELS: Record<SketchConstraintKind, string> = {
  coincident: '重合',
  horizontal: '水平',
  vertical: '垂直',
  parallel: '平行',
  perpendicular: '垂直相交',
  equal: '相等',
  distance: '距离',
  radius: '半径',
  diameter: '直径',
  angle: '角度',
  fix: '固定',
  pointOnEntity: '点在线上',
};

/** 实体的展示名称。 */
export const SKETCH_ENTITY_LABELS: Record<SketchEntityKind, string> = {
  line: '直线',
  circle: '圆',
  rectangle: '矩形',
};

/** 一张草图的完整数据。 */
export interface SketchData {
  /** 草图所在平面。 */
  plane: SketchPlane;
  /** 几何实体。 */
  entities: SketchEntity[];
  /** 约束。 */
  constraints: SketchConstraint[];
}

/** 创建一张空草图。 */
export function createEmptySketch(plane: SketchPlane = 'xy'): SketchData {
  return { plane, entities: [], constraints: [] };
}

/** 生成草图实体的唯一 ID。 */
export function createSketchEntityId(kind: SketchEntityKind): string {
  return createId(kind);
}

/** 生成草图约束的唯一 ID。 */
export function createSketchConstraintId(): string {
  return createId('constraint');
}

/** 约束求解结果。 */
export interface SketchSolveResult {
  /** 是否求解成功（残差收敛到容差内）。 */
  converged: boolean;
  /** 迭代次数。 */
  iterations: number;
  /** 残差最大值。 */
  maxResidual: number;
  /** 未满足的约束说明（为空表示全部满足）。 */
  unsatisfied: string[];
  /** 求解后的草图数据（变量被更新后的副本）。 */
  sketch: SketchData;
}

/** 点引用解析结果。 */
export interface SketchPointRef {
  entityId: string;
  pointKey: 'start' | 'end' | 'center' | 'corner';
}

/**
 * 解析点引用字符串。
 *
 * 支持 `line-1.start`、`circle-1.center`、`rect-1.corner` 三种形式。
 */
export function parsePointRef(reference: string): SketchPointRef | null {
  const index = reference.lastIndexOf('.');
  if (index <= 0 || index >= reference.length - 1) {
    return null;
  }
  const entityId = reference.slice(0, index);
  const pointKey = reference.slice(index + 1);
  if (
    pointKey !== 'start' &&
    pointKey !== 'end' &&
    pointKey !== 'center' &&
    pointKey !== 'corner'
  ) {
    return null;
  }
  return { entityId, pointKey };
}

/** 按 ID 查找实体。 */
export function findEntity(sketch: SketchData, entityId: string): SketchEntity | undefined {
  return sketch.entities.find((entity) => entity.id === entityId);
}

/** 读取实体上的指定点。 */
export function readEntityPoint(
  entity: SketchEntity,
  pointKey: 'start' | 'end' | 'center' | 'corner',
): SketchPoint | null {
  switch (entity.kind) {
    case 'line':
      return pointKey === 'start' ? entity.start : pointKey === 'end' ? entity.end : null;
    case 'circle':
      return pointKey === 'center' ? entity.center : null;
    case 'rectangle':
      return pointKey === 'corner' ? entity.corner : null;
    default:
      return null;
  }
}

/** 深拷贝草图数据，保证求解不会就地修改原始数据。 */
export function cloneSketch(sketch: SketchData): SketchData {
  return {
    plane: sketch.plane,
    entities: sketch.entities.map((entity) => {
      switch (entity.kind) {
        case 'line':
          return { ...entity, start: { ...entity.start }, end: { ...entity.end } };
        case 'circle':
          return { ...entity, center: { ...entity.center } };
        case 'rectangle':
          return { ...entity, corner: { ...entity.corner } };
        default: {
          const exhaustive: never = entity;
          throw new Error(`不支持的草图实体：${String(exhaustive)}`);
        }
      }
    }),
    constraints: sketch.constraints.map((constraint) => ({
      ...constraint,
      entities: [...constraint.entities],
      points: constraint.points ? [...constraint.points] : undefined,
    })),
  };
}
