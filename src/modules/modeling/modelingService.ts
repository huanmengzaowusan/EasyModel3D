/**
 * 建模应用服务。
 *
 * 界面层（工具栏、菜单、快捷键）只能通过它创建模型对象，
 * 不得直接操作 Three.js 场景或工程文档。
 *
 * 调用链：界面 -> ModelingService -> 领域命令 -> 历史栈 -> ProjectDocument -> 视口同步。
 * 文档是唯一数据源：写入文档后，模型树与三维视口都从文档派生，因此天然保持一致。
 *
 * 阶段 6 起，所有创建动作都通过可撤销命令登记，
 * 因此「创建 → 撤销 → 重做」与普通编辑共享同一套历史机制。
 */

import { CreateObjectCommand } from '../../core/history/commands';
import {
  createPrimitiveCommand,
  type CreatePrimitiveInput,
} from '../../core/modeling/createPrimitiveCommand';
import { PLACEMENT_GAP, computePrimitiveExtents } from '../../core/modeling/primitiveExtents';
import {
  isPrimitiveObject,
  type PrimitiveModelObject,
  type PrimitiveType,
} from '../../core/types/document';
import { useDocumentStore } from '../../stores/documentStore';
import { historyService } from '../history/historyService';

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

    const historyResult = historyService.execute(new CreateObjectCommand(result.object));
    if (!historyResult.ok) {
      return fail(historyResult.errors);
    }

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

  /**
   * 复制一个基础几何体。
   *
   * 副本使用相同参数与变换，位置沿 +X 方向平移一个自身宽度加间距，
   * 避免与原对象重叠；副本拥有新的唯一 ID 与名称，并自动选中。
   */
  duplicate(id: string): ModelingResult {
    const state = useDocumentStore.getState();
    const source = state.document.objects.find((object) => object.id === id);
    if (!source) {
      return fail([`对象不存在：${id}`]);
    }
    if (!isPrimitiveObject(source)) {
      return fail(['暂不支持复制该类型对象']);
    }

    const half = computePrimitiveExtents(source.primitiveType, source.parameters).half;
    const result = createPrimitiveCommand(
      {
        type: source.primitiveType,
        parameters: { ...(source.parameters as unknown as Record<string, unknown>) },
        position: [
          source.transform.position[0] + half[0] * 2 + PLACEMENT_GAP,
          source.transform.position[1],
          source.transform.position[2],
        ],
      },
      { existingObjects: state.document.objects },
    );

    if (!result.ok) {
      return fail(result.errors);
    }

    const historyResult = historyService.execute(new CreateObjectCommand(result.object));
    if (!historyResult.ok) {
      return fail(historyResult.errors);
    }

    return { ok: true, object: result.object, errors: [] };
  },
};
