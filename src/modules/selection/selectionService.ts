/**
 * 选择与编辑应用服务。
 *
 * 界面层（视口、属性面板、模型树、命令）只通过本服务改动选中状态与对象属性，
 * 不得直接写入文档状态；所有非法输入都以明确错误返回，绝不静默失败。
 */

import { updatePrimitiveParametersCommand } from '../../core/modeling/updateParametersCommand';
import {
  clampTransform,
  updateObjectTransformCommand,
  type TransformUpdate,
} from '../../core/modeling/updateTransformCommand';
import { selectSelectedObject, useDocumentStore } from '../../stores/documentStore';
import type { ModelObject } from '../../core/types/document';

/** 编辑操作结果。 */
export interface EditingResult {
  ok: boolean;
  /** 失败原因，成功时为空数组。 */
  errors: string[];
  /** 成功时的提示文案，供状态栏直接使用。 */
  message?: string;
}

function ok(message?: string): EditingResult {
  return { ok: true, errors: [], message };
}

function fail(errors: string[]): EditingResult {
  return { ok: false, errors };
}

/** 对象名称长度上限，避免模型树被超长名称撑破。 */
export const MAX_OBJECT_NAME_LENGTH = 64;

export const selectionService = {
  /** 当前选中的对象；没有选中或引用失效时返回 null。 */
  getSelected(): ModelObject | null {
    return selectSelectedObject(useDocumentStore.getState());
  },

  /**
   * 选中对象。
   *
   * 传入 null 清除选择；传入不存在的 ID 视为清除并返回明确错误。
   */
  select(id: string | null): EditingResult {
    const state = useDocumentStore.getState();
    if (id !== null && !state.document.objects.some((object) => object.id === id)) {
      state.selectObject(null);
      return fail([`对象不存在：${id}`]);
    }
    state.selectObject(id);
    return ok();
  },

  /** 清除选择。 */
  clear(): EditingResult {
    useDocumentStore.getState().selectObject(null);
    return ok();
  },

  /**
   * 修改选中对象的尺寸参数。
   *
   * 未提供的参数保持原值；非法值返回错误且不写入文档。
   */
  updateParameters(input: Record<string, unknown>): EditingResult {
    const state = useDocumentStore.getState();
    const target = selectSelectedObject(state);
    if (!target) {
      return fail(['未选中对象']);
    }

    const result = updatePrimitiveParametersCommand(target, input);
    if (!result.ok) {
      return fail(result.errors);
    }
    if (!state.updateObjectParameters(target.id, result.object.parameters)) {
      return fail(['参数写入失败，对象可能已被删除']);
    }
    return ok(`已更新 ${target.name} 的参数`);
  },

  /**
   * 修改对象的变换（位置 / 旋转 / 缩放），非法值不写入文档。
   *
   * 不传 targetId 时作用于当前选中对象；传入 targetId 时作用于指定对象，
   * 供变换手柄按对象精确回写。
   */
  updateTransform(update: TransformUpdate, targetId?: string): EditingResult {
    const state = useDocumentStore.getState();
    const target = targetId
      ? (state.document.objects.find((object) => object.id === targetId) ?? null)
      : selectSelectedObject(state);
    if (!target) {
      return fail(targetId ? [`对象不存在：${targetId}`] : ['未选中对象']);
    }

    const result = updateObjectTransformCommand(target, update);
    if (!result.ok) {
      return fail(result.errors);
    }
    if (!state.updateObjectTransform(target.id, result.transform)) {
      return fail(['变换写入失败，对象可能已被删除']);
    }
    return ok(`已更新 ${target.name} 的变换`);
  },

  /**
   * 接收变换手柄产生的变换值。
   *
   * 手柄可能拖出 0 缩放等非法值，这里先夹取到合法区间再写入文档，
   * 保证几何体始终有效。
   */
  updateTransformFromTool(update: TransformUpdate, targetId?: string): EditingResult {
    return selectionService.updateTransform(clampTransform(update), targetId);
  },

  /** 重命名选中对象。 */
  rename(name: string): EditingResult {
    const state = useDocumentStore.getState();
    const target = selectSelectedObject(state);
    if (!target) {
      return fail(['未选中对象']);
    }
    const trimmed = name.trim();
    if (!trimmed) {
      return fail(['对象名称不能为空']);
    }
    if (trimmed.length > MAX_OBJECT_NAME_LENGTH) {
      return fail([`对象名称不能超过 ${MAX_OBJECT_NAME_LENGTH} 个字符`]);
    }
    if (!state.setObjectName(target.id, trimmed)) {
      return fail(['重命名失败，对象可能已被删除']);
    }
    return ok(`已重命名为 ${trimmed}`);
  },

  /** 删除选中对象，并同步清理模型树、视口与属性面板中的引用。 */
  deleteSelected(): EditingResult {
    const state = useDocumentStore.getState();
    const target = selectSelectedObject(state);
    if (!target) {
      return fail(['未选中对象']);
    }
    if (!state.removeObject(target.id)) {
      return fail(['删除失败，对象可能已被删除']);
    }
    return ok(`已删除 ${target.name}`);
  },
};
