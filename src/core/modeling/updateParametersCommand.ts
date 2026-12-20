/**
 * 基础几何体参数更新命令（领域层，纯函数）。
 *
 * 与创建命令保持一致：非法输入不产生任何副作用，
 * 而是返回明确错误，由应用服务决定如何反馈给用户。
 */

import { isPrimitiveObject, type ModelObject, type PrimitiveModelObject } from '../types/document';
import { validatePrimitiveParameters } from './primitiveSpecs';

/** 参数更新结果。 */
export type UpdateParametersResult =
  { ok: true; object: PrimitiveModelObject } | { ok: false; errors: string[] };

/**
 * 更新基础几何体的尺寸参数。
 *
 * 仅覆盖传入的键，其余参数保持原值；合并后整体按几何体规格重新校验，
 * 因此不会出现「宽度改了但半径没改」的半更新状态。
 */
export function updatePrimitiveParametersCommand(
  object: ModelObject,
  input: Record<string, unknown>,
): UpdateParametersResult {
  if (!isPrimitiveObject(object)) {
    return { ok: false, errors: ['暂不支持编辑该类型对象的参数'] };
  }

  const current = object.parameters as unknown as Record<string, unknown>;
  const merged = { ...current, ...input };

  const validation = validatePrimitiveParameters(object.primitiveType, merged);
  if (!validation.ok) {
    return { ok: false, errors: validation.errors };
  }

  return {
    ok: true,
    object: { ...object, parameters: validation.parameters },
  };
}
