/**
 * 材料应用服务。
 *
 * 界面层（属性面板、材料库对话框、菜单）只能通过本服务读写材料，
 * 不得直接修改工程文档或内置材料库。
 *
 * 材料分配属于文档修改，因此与参数修改一样登记到撤销历史，
 * 保证「分配材料 → 撤销」可以完整回退。
 */

import { SetMaterialCommand } from '../../core/history/commands';
import {
  MATERIAL_CATEGORY_LABELS,
  getBuiltInMaterialLibrary,
  resolveMaterial,
  type Material,
} from '../../core/materials';
import { useDocumentStore } from '../../stores/documentStore';
import { historyService } from '../history/historyService';

/** 材料操作结果。 */
export interface MaterialOperationResult {
  ok: boolean;
  errors: string[];
  message?: string;
}

function ok(message?: string): MaterialOperationResult {
  return { ok: true, errors: [], message };
}

function fail(errors: string[]): MaterialOperationResult {
  return { ok: false, errors };
}

/**
 * 合并内置材料库与工程快照。
 *
 * 快照优先：工程里记录的材料参数是该工程保存时的状态，
 * 不应被本机材料库的更新覆盖。
 */
export function resolveMaterialList(snapshots: Material[] = []): Material[] {
  const merged = new Map<string, Material>();

  for (const material of getBuiltInMaterialLibrary().library.materials) {
    merged.set(material.id, material);
  }
  for (const material of snapshots) {
    merged.set(material.id, material);
  }

  return [...merged.values()].sort((left, right) => {
    if (left.category !== right.category) {
      return left.category.localeCompare(right.category);
    }
    return left.name.localeCompare(right.name, 'zh-Hans-CN');
  });
}

export const materialService = {
  /** 内置材料库当前的校验错误；为空表示材料库可用。 */
  libraryErrors(): string[] {
    return getBuiltInMaterialLibrary().errors;
  },

  /** 当前可用的材料列表（工程快照优先）。 */
  list(): Material[] {
    const document = useDocumentStore.getState().document;
    return resolveMaterialList(document.materials ?? []);
  },

  /** 按 ID 取得材料。 */
  get(materialId: string | null | undefined): Material | null {
    if (!materialId) {
      return null;
    }
    const document = useDocumentStore.getState().document;
    return resolveMaterial(materialId, document.materials ?? []);
  },

  /**
   * 给指定对象分配材料。
   *
   * materialId 传 null 表示清除材料。
   * 材料不存在时返回明确错误，不会写入文档。
   */
  assign(objectId: string, materialId: string | null): MaterialOperationResult {
    const state = useDocumentStore.getState();
    const target = state.document.objects.find((object) => object.id === objectId);
    if (!target) {
      return fail([`对象不存在：${objectId}`]);
    }

    if (materialId !== null) {
      const material = materialService.get(materialId);
      if (!material) {
        return fail([`材料不存在：${materialId}`]);
      }
    }

    if (target.materialId === materialId) {
      return ok();
    }

    const historyResult = historyService.execute(
      new SetMaterialCommand(target.id, target.materialId, materialId),
    );
    if (!historyResult.ok) {
      return fail(historyResult.errors);
    }

    if (materialId === null) {
      return ok(`已清除 ${target.name} 的材料`);
    }
    const material = materialService.get(materialId);
    return ok(`已为 ${target.name} 分配材料 ${material ? material.grade : materialId}`);
  },

  /** 给当前选中对象分配材料。 */
  assignSelected(materialId: string | null): MaterialOperationResult {
    const selectedId = useDocumentStore.getState().selectedObjectId;
    if (!selectedId) {
      return fail(['未选中对象']);
    }
    return materialService.assign(selectedId, materialId);
  },

  /** 材料类别的中文名称。 */
  categoryLabel(category: Material['category']): string {
    return MATERIAL_CATEGORY_LABELS[category];
  },
};
