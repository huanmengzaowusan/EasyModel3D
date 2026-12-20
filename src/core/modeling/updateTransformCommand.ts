/**
 * 模型对象变换更新命令（领域层，纯函数）。
 *
 * 位置单位为工程长度单位（默认 mm），旋转单位为度，缩放为无量纲系数。
 * 校验失败时返回明确错误，不产生任何副作用。
 */

import type { ModelObject, Transform3D, Vec3 } from '../types/document';

/** 位置绝对上限（mm）：防止误输入把模型丢到无穷远。 */
export const MAX_POSITION = 1e7;

/** 旋转绝对上限（度）。 */
export const MAX_ROTATION = 1e5;

/** 缩放系数绝对值下限：0 会让几何体退化。 */
export const MIN_SCALE = 0.01;

/** 缩放系数绝对值上限。 */
export const MAX_SCALE = 1000;

/** 变换的局部更新：未提供的字段保持原值。 */
export interface TransformUpdate {
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
}

/** 变换更新结果。 */
export type UpdateTransformResult =
  { ok: true; object: ModelObject; transform: Transform3D } | { ok: false; errors: string[] };

function isVector3(value: unknown): value is Vec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}

function checkVector(
  label: string,
  value: Vec3 | undefined,
  limit: number,
  errors: string[],
): Vec3 | null {
  if (value === undefined) {
    return null;
  }
  if (!isVector3(value)) {
    errors.push(`「${label}」必须是三个有限数值`);
    return null;
  }
  if (value.some((item) => Math.abs(item) > limit)) {
    errors.push(`「${label}」超出允许范围（±${limit}）`);
    return null;
  }
  return [value[0], value[1], value[2]];
}

function checkScale(value: Vec3 | undefined, errors: string[]): Vec3 | null {
  if (value === undefined) {
    return null;
  }
  if (!isVector3(value)) {
    errors.push('「缩放」必须是三个有限数值');
    return null;
  }
  if (value.some((item) => Math.abs(item) < MIN_SCALE || Math.abs(item) > MAX_SCALE)) {
    errors.push(`「缩放」系数绝对值必须在 ${MIN_SCALE} ~ ${MAX_SCALE} 之间`);
    return null;
  }
  return [value[0], value[1], value[2]];
}

/**
 * 更新模型对象的变换。
 *
 * 校验规则：三个分量都必须是有限数字；位置与旋转不得超过上限；
 * 缩放系数不得为 0（会让几何体退化）。
 */
export function updateObjectTransformCommand(
  object: ModelObject,
  update: TransformUpdate,
): UpdateTransformResult {
  const errors: string[] = [];
  const position = checkVector('位置', update.position, MAX_POSITION, errors);
  const rotation = checkVector('旋转', update.rotation, MAX_ROTATION, errors);
  const scale = checkScale(update.scale, errors);

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const transform: Transform3D = {
    position: position ?? object.transform.position,
    rotation: rotation ?? object.transform.rotation,
    scale: scale ?? object.transform.scale,
  };

  return { ok: true, object: { ...object, transform }, transform };
}

/**
 * 把变换工具产生的任意数值收敛到合法区间。
 *
 * 拖拽手柄可能产生 0 缩放或极大位移，这里在写入文档前做一次夹取，
 * 保证几何体始终有效；数值本身不会因此失真到不可用。
 */
export function clampTransform(update: TransformUpdate): TransformUpdate {
  const clamp = (value: number, limit: number): number => Math.min(limit, Math.max(-limit, value));

  const clampScale = (value: number): number => {
    const sign = value < 0 ? -1 : 1;
    const magnitude = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.abs(value)));
    return sign * magnitude;
  };

  return {
    position: update.position
      ? ([
          clamp(update.position[0], MAX_POSITION),
          clamp(update.position[1], MAX_POSITION),
          clamp(update.position[2], MAX_POSITION),
        ] as Vec3)
      : undefined,
    rotation: update.rotation
      ? ([
          clamp(update.rotation[0], MAX_ROTATION),
          clamp(update.rotation[1], MAX_ROTATION),
          clamp(update.rotation[2], MAX_ROTATION),
        ] as Vec3)
      : undefined,
    scale: update.scale
      ? ([
          clampScale(update.scale[0]),
          clampScale(update.scale[1]),
          clampScale(update.scale[2]),
        ] as Vec3)
      : undefined,
  };
}
