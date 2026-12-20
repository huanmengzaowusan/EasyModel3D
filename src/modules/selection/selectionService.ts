/**
 * 选择与编辑应用服务。
 *
 * 界面层（视口、属性面板、模型树、命令）只通过本服务改动选中状态与对象属性，
 * 不得直接写入文档状态；所有非法输入都以明确错误返回，绝不静默失败。
 *
 * 阶段 6 起，所有文档修改都以可撤销命令执行：
 * 参数、变换、重命名、删除与显隐都能通过历史栈回退。
 */

import {
  DeleteObjectCommand,
  RenameObjectCommand,
  SetVisibilityCommand,
  TransformObjectCommand,
  UpdateParametersCommand,
} from '../../core/history/commands';
import { updateObjectParametersCommand } from '../../core/modeling/updateParametersCommand';
import {
  clampTransform,
  updateObjectTransformCommand,
  type TransformUpdate,
} from '../../core/modeling/updateTransformCommand';
import { selectSelectedObject, useDocumentStore } from '../../stores/documentStore';
import type { ModelObject } from '../../core/types/document';
import { historyService } from '../history/historyService';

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

/**
 * 当前变换拖拽会话。
 *
 * 一次鼠标按下到释放之间的连续回写属于同一组操作：
 * 它们会合并为一条历史记录，撤销一次即可回到拖拽开始之前。
 * 每次会话都有独立编号，因此两次独立拖拽不会被误合并。
 */
let transformSessionCounter = 0;
let activeTransformSession: { objectId: string; group: string } | null = null;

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
   * 修改选中对象的参数。
   *
   * 覆盖基础几何体的尺寸参数与特征的拉伸距离 / 旋转角度；
   * 未提供的参数保持原值；非法值返回错误且不写入文档。
   */
  updateParameters(input: Record<string, unknown>): EditingResult {
    const state = useDocumentStore.getState();
    const target = selectSelectedObject(state);
    if (!target) {
      return fail(['未选中对象']);
    }

    const result = updateObjectParametersCommand(target, input);
    if (!result.ok) {
      return fail(result.errors);
    }
    const historyResult = historyService.execute(
      new UpdateParametersCommand(target.id, target.parameters, result.object.parameters),
    );
    if (!historyResult.ok) {
      return fail(historyResult.errors);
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
    return selectionService.applyTransform(update, targetId, null);
  },

  /**
   * 接收变换手柄产生的变换值。
   *
   * 手柄可能拖出 0 缩放等非法值，这里先夹取到合法区间再写入文档，
   * 保证几何体始终有效。
   *
   * 同一次拖拽内的连续回写会带上同一个合并分组，
   * 从而合并为一条历史记录；拖拽结束或属性面板手工输入则各自独立成步。
   */
  updateTransformFromTool(update: TransformUpdate, targetId?: string): EditingResult {
    const mergeGroup =
      activeTransformSession && activeTransformSession.objectId === targetId
        ? activeTransformSession.group
        : null;
    return selectionService.applyTransform(clampTransform(update), targetId, mergeGroup);
  },

  /** 开始一次变换拖拽会话。 */
  beginTransformSession(objectId: string): void {
    transformSessionCounter += 1;
    activeTransformSession = {
      objectId,
      group: `transform:${objectId}:${transformSessionCounter}`,
    };
  },

  /** 结束当前变换拖拽会话。 */
  endTransformSession(): void {
    activeTransformSession = null;
  },

  /**
   * 变换写入的统一实现。
   *
   * mergeGroup 为 null 时该次变换独立成步；否则与同组的相邻步骤合并。
   */
  applyTransform(
    update: TransformUpdate,
    targetId: string | undefined,
    mergeGroup: string | null,
  ): EditingResult {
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
    const historyResult = historyService.execute(
      new TransformObjectCommand(target.id, target.transform, result.transform, mergeGroup),
    );
    if (!historyResult.ok) {
      return fail(historyResult.errors);
    }
    return ok(`已更新 ${target.name} 的变换`);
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
    if (trimmed === target.name) {
      return ok();
    }
    const historyResult = historyService.execute(
      new RenameObjectCommand(target.id, target.name, trimmed),
    );
    if (!historyResult.ok) {
      return fail(historyResult.errors);
    }
    return ok(`已重命名为 ${trimmed}`);
  },

  /** 设置对象的显示状态。 */
  setVisibility(id: string, visible: boolean): EditingResult {
    const state = useDocumentStore.getState();
    const target = state.document.objects.find((object) => object.id === id);
    if (!target) {
      return fail([`对象不存在：${id}`]);
    }
    if (target.visible === visible) {
      return ok();
    }
    const historyResult = historyService.execute(
      new SetVisibilityCommand(id, target.visible, visible),
    );
    if (!historyResult.ok) {
      return fail(historyResult.errors);
    }
    return ok(visible ? `已显示 ${target.name}` : `已隐藏 ${target.name}`);
  },

  /** 切换对象的显示状态。 */
  toggleVisibility(id: string): EditingResult {
    const target = useDocumentStore.getState().document.objects.find((object) => object.id === id);
    if (!target) {
      return fail([`对象不存在：${id}`]);
    }
    return selectionService.setVisibility(id, !target.visible);
  },

  /** 删除选中对象，并同步清理模型树、视口与属性面板中的引用。 */
  deleteSelected(): EditingResult {
    const state = useDocumentStore.getState();
    const target = selectSelectedObject(state);
    if (!target) {
      return fail(['未选中对象']);
    }
    const index = state.document.objects.findIndex((object) => object.id === target.id);
    const historyResult = historyService.execute(new DeleteObjectCommand(target, index));
    if (!historyResult.ok) {
      return fail(historyResult.errors);
    }
    return ok(`已删除 ${target.name}`);
  },
};
