/**
 * 特征参数规格（核心领域层，纯数据）。
 *
 * 特征的可编辑参数与基础几何体不同：
 * - 拉伸：距离（mm）；
 * - 旋转：角度（°）。
 *
 * 参数变化后特征会自动重新求值（依赖签名机制），
 * 因此这里只需要保证取值合法。
 */

import type { FeatureType } from './types';

/** 单个特征参数的规格。 */
export interface FeatureParameterSpec {
  /** 参数键名，与 parameters 中的字段一致。 */
  key: string;
  /** 界面展示名称。 */
  label: string;
  /** 参数单位。 */
  unit: 'mm' | '°';
  /** 允许的最小值（含）。 */
  min: number;
  /** 允许的最大值（含）。 */
  max: number;
  /** 界面输入步长。 */
  step: number;
}

/** 特征参数规格表。 */
export const FEATURE_PARAMETER_SPECS: Record<FeatureType, FeatureParameterSpec[]> = {
  extrude: [
    { key: 'distance', label: '拉伸距离', unit: 'mm', min: 0.01, max: 1_000_000, step: 1 },
  ],
  revolve: [
    { key: 'angle', label: '旋转角度', unit: '°', min: 0.01, max: 360, step: 5 },
  ],
};

/** 特征参数展示条目。 */
export interface FeatureParameterEntry {
  key: string;
  label: string;
  value: number;
  unit: 'mm' | '°';
  step: number;
}

/** 按规格顺序取出特征参数条目，供属性面板展示。 */
export function listFeatureParameters(
  type: FeatureType,
  parameters: Record<string, number | string | boolean>,
): FeatureParameterEntry[] {
  const record = parameters as Record<string, unknown>;
  return FEATURE_PARAMETER_SPECS[type].map((spec) => ({
    key: spec.key,
    label: spec.label,
    value: typeof record[spec.key] === 'number' ? (record[spec.key] as number) : spec.min,
    unit: spec.unit,
    step: spec.step,
  }));
}

/** 特征参数校验结果。 */
export type FeatureParameterValidation =
  | { ok: true; parameters: Record<string, number> }
  | { ok: false; errors: string[] };

/**
 * 校验特征参数。
 *
 * 只允许出现规格中定义的键，且数值必须落在允许区间内；
 * 非法输入不产生副作用，由调用方给出明确提示。
 */
export function validateFeatureParameters(
  type: FeatureType,
  parameters: Record<string, unknown>,
): FeatureParameterValidation {
  const specs = FEATURE_PARAMETER_SPECS[type];
  const errors: string[] = [];
  const result: Record<string, number> = {};

  for (const spec of specs) {
    const raw = parameters[spec.key];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      errors.push(`参数「${spec.label}」必须是有限数字`);
      continue;
    }
    if (raw < spec.min || raw > spec.max) {
      errors.push(`参数「${spec.label}」必须在 ${spec.min} ~ ${spec.max} ${spec.unit} 之间`);
      continue;
    }
    result[spec.key] = raw;
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, parameters: result };
}
