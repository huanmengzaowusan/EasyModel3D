/**
 * 材料库读取与解析（核心领域层）。
 *
 * 内置材料库来自 materials/materials.json，随应用一起打包。
 * 读取时必须经过校验：坏数据不会进入计算流程，只会作为错误暴露出来。
 *
 * 材料解析优先级：工程内材料快照 > 内置材料库。
 * 快照保证工程自包含，内置库保证新工程开箱即用。
 */

import rawLibrary from '../../../materials/materials.json';
import type { ModelObject } from '../types/document';
import { validateMaterialLibrary } from './validator';
import type { Material, MaterialLibraryData, MaterialSnapshot } from './types';

interface CachedLibrary {
  library: MaterialLibraryData;
  errors: string[];
}

let cached: CachedLibrary | null = null;

/**
 * 读取内置材料库。
 *
 * 校验失败时返回空库与错误列表，调用方必须把错误显示给用户，
 * 不能静默使用空材料库假装一切正常。
 */
export function getBuiltInMaterialLibrary(): CachedLibrary {
  if (!cached) {
    const result = validateMaterialLibrary(rawLibrary);
    cached = {
      library:
        result.ok && result.library ? result.library : { schemaVersion: '1.0', materials: [] },
      errors: result.errors,
    };
  }
  return cached;
}

/** 内置材料列表。 */
export function listBuiltInMaterials(): Material[] {
  return getBuiltInMaterialLibrary().library.materials;
}

/** 按 ID 查找内置材料。 */
export function findBuiltInMaterial(id: string): Material | null {
  return listBuiltInMaterials().find((material) => material.id === id) ?? null;
}

/**
 * 解析材料 ID 对应的材料。
 *
 * 先查工程快照，再查内置库；两者都没有时返回 null，
 * 表示该材料已不可用（例如工程来自其他机器且材料库被裁剪过）。
 */
export function resolveMaterial(
  materialId: string | null | undefined,
  snapshots: MaterialSnapshot[] = [],
): Material | null {
  if (!materialId) {
    return null;
  }
  const snapshot = snapshots.find((item) => item.id === materialId);
  if (snapshot) {
    return snapshot;
  }
  return findBuiltInMaterial(materialId);
}

/**
 * 汇总工程中实际用到的材料快照。
 *
 * 只收录被对象引用过的材料，未使用的材料不写入工程文件。
 */
export function buildMaterialSnapshots(
  objects: ModelObject[],
  snapshots: MaterialSnapshot[] = [],
): MaterialSnapshot[] {
  const result: MaterialSnapshot[] = [];
  const seen = new Set<string>();

  for (const object of objects) {
    if (!object.materialId || seen.has(object.materialId)) {
      continue;
    }
    const material = resolveMaterial(object.materialId, snapshots);
    if (!material) {
      continue;
    }
    seen.add(material.id);
    result.push({ ...material, properties: { ...material.properties } });
  }

  return result;
}
