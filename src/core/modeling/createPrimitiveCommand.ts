/**
 * 基础几何体创建命令（领域层）。
 *
 * 纯函数：输入创建请求与当前工程上下文，输出新的模型对象或明确错误。
 * 不接触 React、Zustand 与 Three.js，便于单元测试与后续复用。
 */

import {
  createId,
  type ModelObject,
  type PrimitiveModelObject,
  type PrimitiveType,
  type Vec3,
} from '../types/document';
import { computeCascadePosition } from './primitiveExtents';
import { getPrimitiveSpec, validatePrimitiveParameters } from './primitiveSpecs';

/** 创建请求。 */
export interface CreatePrimitiveInput {
  type: PrimitiveType;
  /** 覆盖默认参数；非法值会导致创建失败，不会生成无效模型。 */
  parameters?: Record<string, unknown>;
  /** 显式指定对象 ID；与工程中已有 ID 冲突时创建失败。 */
  id?: string;
  /** 显式指定名称，默认按同类型数量自动编号。 */
  name?: string;
  /** 显式指定位置，默认按已有对象自动排布。 */
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
}

/** 创建上下文：当前工程中的已有对象。 */
export interface CreatePrimitiveContext {
  existingObjects: ModelObject[];
}

/** 创建结果。 */
export type CreatePrimitiveResult =
  { ok: true; object: PrimitiveModelObject } | { ok: false; errors: string[] };

/** 生成同类型对象的显示名称，例如「长方体 1」。 */
export function buildPrimitiveName(type: PrimitiveType, existingObjects: ModelObject[]): string {
  const label = getPrimitiveSpec(type).label;
  const sameType = existingObjects.filter(
    (object) => object.kind === 'primitive' && object.primitiveType === type,
  ).length;
  return `${label} ${sameType + 1}`;
}

/** 生成不与已有对象冲突的 ID。 */
function generateUniqueId(existingIds: Set<string>, fallbackIndex: number): string {
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = createId('body');
    if (!existingIds.has(candidate)) {
      return candidate;
    }
  }
  // 极端情况下退化为确定性序号 ID，仍然保证唯一。
  let counter = fallbackIndex + 1;
  let candidate = `body-manual-${counter}`;
  while (existingIds.has(candidate)) {
    counter += 1;
    candidate = `body-manual-${counter}`;
  }
  return candidate;
}

/**
 * 执行创建命令。
 *
 * 失败情形：参数非法、显式 ID 与已有对象重复。
 */
export function createPrimitiveCommand(
  input: CreatePrimitiveInput,
  context: CreatePrimitiveContext,
): CreatePrimitiveResult {
  const validation = validatePrimitiveParameters(input.type, input.parameters);
  if (!validation.ok) {
    return { ok: false, errors: validation.errors };
  }

  const existingIds = new Set(context.existingObjects.map((object) => object.id));

  let id: string;
  if (input.id) {
    if (existingIds.has(input.id)) {
      return { ok: false, errors: [`对象 ID 重复：${input.id}`] };
    }
    id = input.id;
  } else {
    id = generateUniqueId(existingIds, context.existingObjects.length);
  }

  const name = input.name ?? buildPrimitiveName(input.type, context.existingObjects);
  const position =
    input.position ??
    computeCascadePosition(context.existingObjects, input.type, validation.parameters);

  const object: PrimitiveModelObject = {
    id,
    name,
    kind: 'primitive',
    primitiveType: input.type,
    parameters: validation.parameters,
    transform: {
      position,
      rotation: input.rotation ?? [0, 0, 0],
      scale: input.scale ?? [1, 1, 1],
    },
    materialId: null,
    visible: true,
  };

  return { ok: true, object };
}
