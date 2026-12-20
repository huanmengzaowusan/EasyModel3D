/**
 * 建模应用服务。
 *
 * 界面层（工具栏、菜单、快捷键）只能通过它创建模型对象，
 * 不得直接操作 Three.js 场景或工程文档。
 *
 * 调用链：界面 -> ModelingService -> 领域命令 -> ProjectDocument -> 视口同步。
 * 文档是唯一数据源：写入文档后，模型树与三维视口都从文档派生，因此天然保持一致。
 */

import {
  createPrimitiveCommand,
  type CreatePrimitiveInput,
} from '../../core/modeling/createPrimitiveCommand';
import type { PrimitiveModelObject, PrimitiveType } from '../../core/types/document';
import { useDocumentStore } from '../../stores/documentStore';

/** 建模操作结果。 */
export interface ModelingResult {
  ok: boolean;
  /** 创建成功时为新对象，失败时为 null。 */
  object: PrimitiveModelObject | null;
  /** 失败原因，成功时为空数组。 */
  errors: string[];
}

function fail(errors: string[]): ModelingResult {
  return { ok: false, object: null, errors };
}

export const modelingService = {
  /**
   * 创建基础几何体并写入工程文档。
   *
   * 参数非法或 ID 重复时不会写入文档，也不会产生无效模型。
   */
  createPrimitive(
    type: PrimitiveType,
    overrides: Partial<Omit<CreatePrimitiveInput, 'type'>> = {},
  ): ModelingResult {
    const state = useDocumentStore.getState();
    const result = createPrimitiveCommand(
      { type, ...overrides },
      { existingObjects: state.document.objects },
    );

    if (!result.ok) {
      return fail(result.errors);
    }

    try {
      state.addObject(result.object);
    } catch (error) {
      return fail([error instanceof Error ? error.message : String(error)]);
    }

    state.selectObject(result.object.id);
    return { ok: true, object: result.object, errors: [] };
  },

  createBox(): ModelingResult {
    return modelingService.createPrimitive('box');
  },

  createSphere(): ModelingResult {
    return modelingService.createPrimitive('sphere');
  },

  createCylinder(): ModelingResult {
    return modelingService.createPrimitive('cylinder');
  },

  createCone(): ModelingResult {
    return modelingService.createPrimitive('cone');
  },
};
