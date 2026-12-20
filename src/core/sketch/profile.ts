/**
 * 草图轮廓提取（核心领域层，纯函数）。
 *
 * 草图是二维的，但特征需要三维轮廓：
 * - 直线按端点首尾相接拼成闭合回路；
 * - 矩形展开为 4 点回路；
 * - 圆作为独立的圆形轮廓（旋转成环类特征，或拉伸成圆柱）。
 *
 * 轮廓坐标按草图所在平面映射到世界坐标（mm）。
 */

import type { Vec3 } from '../types/document';
import type { SketchData, SketchEntity, SketchPlane } from './types';

/** 闭合轮廓（世界坐标顶点）。 */
export interface SketchLoopProfile {
  kind: 'loop';
  points: Vec3[];
  /** 内轮廓（孔），世界坐标顶点列表。 */
  holes: Vec3[][];
}

/** 圆形轮廓。 */
export interface SketchCircleProfile {
  kind: 'circle';
  center: Vec3;
  /** 轮廓平面法向轴。 */
  axis: 'x' | 'y' | 'z';
  radius: number;
}

export type SketchProfile = SketchLoopProfile | SketchCircleProfile;

/** 轮廓提取结果。 */
export interface SketchProfileResult {
  ok: boolean;
  /** 提取到的轮廓。 */
  profiles: SketchProfile[];
  /** 失败或提示信息。 */
  errors: string[];
  /** 提示信息（例如「存在多个闭合轮廓，已选择最大的作为外轮廓」）。 */
  notes: string[];
}

/** 端点匹配容差（mm）。 */
const JOIN_TOLERANCE = 1e-4;

/** 把草图平面坐标映射为世界坐标。 */
export function mapSketchPoint(plane: SketchPlane, x: number, y: number): Vec3 {
  if (plane === 'xz') {
    return [x, 0, y];
  }
  if (plane === 'yz') {
    return [0, x, y];
  }
  return [x, y, 0];
}

/** 轮廓平面的法向轴。 */
export function sketchPlaneAxis(plane: SketchPlane): 'x' | 'y' | 'z' {
  if (plane === 'xz') {
    return 'y';
  }
  if (plane === 'yz') {
    return 'x';
  }
  return 'z';
}

/** 两点是否重合。 */
function samePoint(left: Vec3, right: Vec3): boolean {
  return (
    Math.abs(left[0] - right[0]) <= JOIN_TOLERANCE &&
    Math.abs(left[1] - right[1]) <= JOIN_TOLERANCE &&
    Math.abs(left[2] - right[2]) <= JOIN_TOLERANCE
  );
}

/** 多边形面积（用于判断外轮廓）。 */
function polygonArea(points: Vec3[]): number {
  let sum = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    sum += current[0] * next[1] - next[0] * current[1];
  }
  return sum / 2;
}

/** 直线实体。 */
interface Edge {
  start: Vec3;
  end: Vec3;
  used: boolean;
}

/**
 * 把直线首尾相接拼成闭合回路。
 *
 * 未闭合的链会被丢弃：特征需要闭合轮廓才能生成实体。
 */
function buildLoops(edges: Edge[]): { loops: Vec3[][]; openChains: number } {
  const loops: Vec3[][] = [];
  let openChains = 0;

  for (const seed of edges) {
    if (seed.used) {
      continue;
    }
    seed.used = true;
    const chain: Vec3[] = [seed.start, seed.end];
    let current = seed.end;

    let extended = true;
    while (extended) {
      extended = false;
      for (const edge of edges) {
        if (edge.used) {
          continue;
        }
        if (samePoint(edge.start, current)) {
          edge.used = true;
          chain.push(edge.end);
          current = edge.end;
          extended = true;
          break;
        }
        if (samePoint(edge.end, current)) {
          edge.used = true;
          chain.push(edge.start);
          current = edge.start;
          extended = true;
          break;
        }
      }
    }

    if (chain.length >= 4 && samePoint(chain[0], chain[chain.length - 1])) {
      chain.pop();
      loops.push(chain);
    } else {
      openChains += 1;
    }
  }

  return { loops, openChains };
}

/**
 * 提取草图轮廓。
 *
 * 结果中第一个闭合轮廓为外轮廓（面积最大者），
 * 其余闭合轮廓作为内轮廓（孔）挂在同一个轮廓上。
 */
export function buildSketchProfiles(sketch: SketchData): SketchProfileResult {
  const errors: string[] = [];
  const notes: string[] = [];

  const edges: Edge[] = [];
  const rectangles: Vec3[][] = [];
  const circles: SketchCircleProfile[] = [];

  for (const entity of sketch.entities) {
    if (entity.kind === 'line') {
      edges.push({
        start: mapSketchPoint(sketch.plane, entity.start.x, entity.start.y),
        end: mapSketchPoint(sketch.plane, entity.end.x, entity.end.y),
        used: false,
      });
      continue;
    }
    if (entity.kind === 'rectangle') {
      const { corner, width, height } = entity;
      const points: Vec3[] = [
        mapSketchPoint(sketch.plane, corner.x, corner.y),
        mapSketchPoint(sketch.plane, corner.x + width, corner.y),
        mapSketchPoint(sketch.plane, corner.x + width, corner.y + height),
        mapSketchPoint(sketch.plane, corner.x, corner.y + height),
      ];
      rectangles.push(points);
      continue;
    }
    circles.push({
      kind: 'circle',
      center: mapSketchPoint(sketch.plane, entity.center.x, entity.center.y),
      axis: sketchPlaneAxis(sketch.plane),
      radius: entity.radius,
    });
  }

  const { loops, openChains } = buildLoops(edges);
  const allLoops = [...loops, ...rectangles];

  if (openChains > 0) {
    notes.push(`${openChains} 段直线没有构成闭合轮廓，已忽略`);
  }

  if (allLoops.length === 0 && circles.length === 0) {
    errors.push('草图中没有可用于生成特征的闭合轮廓');
    return { ok: false, profiles: [], errors, notes };
  }

  const profiles: SketchProfile[] = [];

  if (allLoops.length > 0) {
    const sorted = [...allLoops].sort(
      (left, right) => Math.abs(polygonArea(right)) - Math.abs(polygonArea(left)),
    );
    const outer = sorted[0];
    const holes = sorted.slice(1);
    if (holes.length > 0) {
      notes.push(`检测到 ${holes.length} 个内轮廓，将作为孔处理`);
    }
    profiles.push({ kind: 'loop', points: outer, holes });
  }

  for (const circle of circles) {
    profiles.push(circle);
  }

  return { ok: true, profiles, errors, notes };
}

/** 统计草图实体数量，供界面展示。 */
export function countSketchEntities(sketch: SketchData): {
  lines: number;
  circles: number;
  rectangles: number;
  constraints: number;
} {
  let lines = 0;
  let circles = 0;
  let rectangles = 0;
  for (const entity of sketch.entities as SketchEntity[]) {
    if (entity.kind === 'line') {
      lines += 1;
    } else if (entity.kind === 'circle') {
      circles += 1;
    } else {
      rectangles += 1;
    }
  }
  return { lines, circles, rectangles, constraints: sketch.constraints.length };
}
