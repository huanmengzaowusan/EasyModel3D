/**
 * 核心领域类型：工程文档与模型对象。
 *
 * 阶段 3 起把模型对象拆分为「基础几何体」与「通用对象」两类，
 * 基础几何体的参数按类型细分，不再依赖无约束的 Record。
 */

import type { MaterialSnapshot } from '../materials/types';

export const SCHEMA_VERSION = '1.0';

export type Vec3 = [number, number, number];

export type LengthUnit = 'mm' | 'cm' | 'm' | 'in';
export type MassUnit = 'kg' | 'g' | 't';

export interface Transform3D {
  /** 位置，单位与工程长度单位一致（默认 mm）。 */
  position: Vec3;
  /** 旋转角，单位为度，依次绕 X / Y / Z 轴。 */
  rotation: Vec3;
  /** 缩放系数。 */
  scale: Vec3;
}

export type ModelObjectKind = 'primitive' | 'solid' | 'mesh' | 'sketch' | 'feature';

export type PrimitiveType = 'box' | 'sphere' | 'cylinder' | 'cone';

/** 长方体参数（mm）。 */
export interface BoxParameters {
  width: number;
  height: number;
  depth: number;
}

/** 球体参数（mm）。 */
export interface SphereParameters {
  radius: number;
}

/** 圆柱体参数（mm）。 */
export interface CylinderParameters {
  radius: number;
  height: number;
}

/** 圆锥体参数（mm）。 */
export interface ConeParameters {
  radius: number;
  height: number;
}

/** 基础几何体参数集合，按 primitiveType 区分。 */
export type PrimitiveParameters =
  BoxParameters | SphereParameters | CylinderParameters | ConeParameters;

/** 工程文档：阶段 5 起随工程文件一起持久化。 */
export interface ProjectDocument {
  schemaVersion: string;
  projectId: string;
  name: string;
  lengthUnit: LengthUnit;
  massUnit: MassUnit;
  objects: ModelObject[];
  /**
   * 阶段 7：工程内实际用到的材料快照。
   *
   * 保存时写入快照，保证工程自包含且可复现：
   * 即使本机材料库后续变化，重新打开工程仍得到当时使用的材料参数。
   * 未指定材料的工程不写入该字段。
   */
  materials?: MaterialSnapshot[];
}

export interface ModelObjectBase {
  id: string;
  name: string;
  transform: Transform3D;
  materialId: string | null;
  visible: boolean;
}

/** 阶段 3 的基础几何体对象。 */
export interface PrimitiveModelObject extends ModelObjectBase {
  kind: 'primitive';
  primitiveType: PrimitiveType;
  parameters: PrimitiveParameters;
}

/** 实体、网格、草图与特征等后续阶段使用的通用对象。 */
export interface GenericModelObject extends ModelObjectBase {
  kind: Exclude<ModelObjectKind, 'primitive'>;
  parameters: Record<string, number | string | boolean>;
}

export type ModelObject = PrimitiveModelObject | GenericModelObject;

/** 判断对象是否为阶段 3 的基础几何体。 */
export function isPrimitiveObject(object: ModelObject): object is PrimitiveModelObject {
  return object.kind === 'primitive';
}

/** 单位变换矩阵。 */
export function createTransform(
  position: Vec3 = [0, 0, 0],
  rotation: Vec3 = [0, 0, 0],
  scale: Vec3 = [1, 1, 1],
): Transform3D {
  return { position, rotation, scale };
}

/** 生成带前缀的稳定唯一 ID。 */
export function createId(prefix: string): string {
  const cryptoRef = globalThis.crypto;
  const suffix =
    cryptoRef && typeof cryptoRef.randomUUID === 'function'
      ? cryptoRef.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${suffix}`;
}

export function createEmptyProject(name = '未命名工程'): ProjectDocument {
  return {
    schemaVersion: SCHEMA_VERSION,
    projectId: createId('project'),
    name,
    lengthUnit: 'mm',
    massUnit: 'kg',
    objects: [],
  };
}

export interface ModelTreeGroup {
  id: string;
  label: string;
  kinds: ModelObjectKind[];
}

export const MODEL_TREE_GROUPS: ModelTreeGroup[] = [
  { id: 'solids', label: '实体', kinds: ['primitive', 'solid'] },
  { id: 'sketches', label: '草图', kinds: ['sketch'] },
  { id: 'features', label: '特征', kinds: ['feature'] },
  { id: 'meshes', label: '网格', kinds: ['mesh'] },
];

/** 按模型树分组归类对象，返回 分类ID -> 对象列表。 */
export function groupObjectsByKind(objects: ModelObject[]): Map<string, ModelObject[]> {
  const grouped = new Map<string, ModelObject[]>();
  for (const group of MODEL_TREE_GROUPS) {
    grouped.set(group.id, []);
  }
  for (const object of objects) {
    const group = MODEL_TREE_GROUPS.find((item) => item.kinds.includes(object.kind));
    if (!group) {
      continue;
    }
    const bucket = grouped.get(group.id);
    if (bucket) {
      bucket.push(object);
    }
  }
  return grouped;
}
