/**
 * 核心领域类型：工程文档与模型对象。
 * 阶段 1 只定义骨架类型，后续阶段（建模 / 参数化 / CAE）在其上扩展。
 */

export const SCHEMA_VERSION = '1.0';

export type Vec3 = [number, number, number];

export type LengthUnit = 'mm' | 'cm' | 'm' | 'in';
export type MassUnit = 'kg' | 'g' | 't';

export interface Transform3D {
  position: Vec3;
  rotation: Vec3;
  scale: Vec3;
}

export type ModelObjectKind = 'primitive' | 'solid' | 'mesh' | 'sketch' | 'feature';

export type PrimitiveType = 'box' | 'sphere' | 'cylinder' | 'cone';

export interface ModelObject {
  id: string;
  name: string;
  kind: ModelObjectKind;
  primitiveType?: PrimitiveType;
  parameters: Record<string, number | string | boolean>;
  transform: Transform3D;
  materialId: string | null;
  visible: boolean;
}

export interface ProjectDocument {
  schemaVersion: string;
  projectId: string;
  name: string;
  lengthUnit: LengthUnit;
  massUnit: MassUnit;
  objects: ModelObject[];
}

/** 生成带前缀的稳定唯一 ID（阶段 3 创建几何体时复用）。 */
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
