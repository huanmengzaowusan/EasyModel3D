/**
 * 基础几何体规格：默认值、取值范围与展示名称。
 *
 * 这是纯领域数据，不依赖 Three.js 与界面层，
 * 因此创建校验、参数展示与文档写入共用同一份定义。
 */

import type { PrimitiveParameters, PrimitiveType } from '../types/document';

/** 单个参数的规格定义。 */
export interface PrimitiveParameterSpec {
  /** 参数键名，与 parameters 中的字段一致。 */
  key: string;
  /** 界面展示名称。 */
  label: string;
  /** 默认值（mm）。 */
  defaultValue: number;
  /** 允许的最小值（mm，含）。 */
  min: number;
  /** 允许的最大值（mm，含）。 */
  max: number;
}

/** 一种基础几何体的完整规格。 */
export interface PrimitiveSpec {
  type: PrimitiveType;
  /** 界面展示名称，如「长方体」。 */
  label: string;
  /** 参数规格，顺序即界面展示顺序。 */
  parameters: PrimitiveParameterSpec[];
}

/** 尺寸下限：0.01 mm，避免生成退化为零尺寸的无效几何体。 */
export const MIN_PRIMITIVE_SIZE = 0.01;

/** 尺寸上限：1000 m，足以覆盖绝大多数学习与教学模型。 */
export const MAX_PRIMITIVE_SIZE = 1_000_000;

export const PRIMITIVE_SPECS: Record<PrimitiveType, PrimitiveSpec> = {
  box: {
    type: 'box',
    label: '长方体',
    parameters: [
      {
        key: 'width',
        label: '宽度',
        defaultValue: 100,
        min: MIN_PRIMITIVE_SIZE,
        max: MAX_PRIMITIVE_SIZE,
      },
      {
        key: 'height',
        label: '高度',
        defaultValue: 50,
        min: MIN_PRIMITIVE_SIZE,
        max: MAX_PRIMITIVE_SIZE,
      },
      {
        key: 'depth',
        label: '深度',
        defaultValue: 30,
        min: MIN_PRIMITIVE_SIZE,
        max: MAX_PRIMITIVE_SIZE,
      },
    ],
  },
  sphere: {
    type: 'sphere',
    label: '球体',
    parameters: [
      {
        key: 'radius',
        label: '半径',
        defaultValue: 30,
        min: MIN_PRIMITIVE_SIZE,
        max: MAX_PRIMITIVE_SIZE,
      },
    ],
  },
  cylinder: {
    type: 'cylinder',
    label: '圆柱体',
    parameters: [
      {
        key: 'radius',
        label: '半径',
        defaultValue: 25,
        min: MIN_PRIMITIVE_SIZE,
        max: MAX_PRIMITIVE_SIZE,
      },
      {
        key: 'height',
        label: '高度',
        defaultValue: 60,
        min: MIN_PRIMITIVE_SIZE,
        max: MAX_PRIMITIVE_SIZE,
      },
    ],
  },
  cone: {
    type: 'cone',
    label: '圆锥体',
    parameters: [
      {
        key: 'radius',
        label: '半径',
        defaultValue: 25,
        min: MIN_PRIMITIVE_SIZE,
        max: MAX_PRIMITIVE_SIZE,
      },
      {
        key: 'height',
        label: '高度',
        defaultValue: 60,
        min: MIN_PRIMITIVE_SIZE,
        max: MAX_PRIMITIVE_SIZE,
      },
    ],
  },
};

/** 全部基础几何体类型。 */
export const PRIMITIVE_TYPES: PrimitiveType[] = ['box', 'sphere', 'cylinder', 'cone'];

export function getPrimitiveSpec(type: PrimitiveType): PrimitiveSpec {
  const spec = PRIMITIVE_SPECS[type];
  if (!spec) {
    throw new Error(`未定义的几何体规格：${type}`);
  }
  return spec;
}

/** 参数校验结果。 */
export type PrimitiveValidation =
  { ok: true; parameters: PrimitiveParameters } | { ok: false; errors: string[] };

/**
 * 校验并归一化几何体参数。
 *
 * 未提供的参数使用规格默认值；缺失、非法或超出范围的参数会返回明确错误，
 * 不会生成无效模型。未知键会被忽略。
 */
export function validatePrimitiveParameters(
  type: PrimitiveType,
  input?: Record<string, unknown>,
): PrimitiveValidation {
  const spec = getPrimitiveSpec(type);
  const errors: string[] = [];
  const values: Record<string, number> = {};

  for (const parameter of spec.parameters) {
    const raw = input ? input[parameter.key] : undefined;
    if (raw === undefined || raw === null) {
      values[parameter.key] = parameter.defaultValue;
      continue;
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      errors.push(`「${parameter.label}」必须是有限数字`);
      continue;
    }
    if (raw < parameter.min || raw > parameter.max) {
      errors.push(
        `「${parameter.label}」必须在 ${parameter.min} ~ ${parameter.max} mm 之间，当前为 ${raw}`,
      );
      continue;
    }
    values[parameter.key] = raw;
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, parameters: values as unknown as PrimitiveParameters };
}

/** 参数展示条目：键、名称与数值。 */
export interface PrimitiveParameterEntry {
  key: string;
  label: string;
  value: number;
}

/** 按规格顺序取出参数条目，供属性面板展示。 */
export function listPrimitiveParameters(
  type: PrimitiveType,
  parameters: PrimitiveParameters,
): PrimitiveParameterEntry[] {
  const record = parameters as unknown as Record<string, number>;
  return getPrimitiveSpec(type).parameters.map((parameter) => ({
    key: parameter.key,
    label: parameter.label,
    value: record[parameter.key],
  }));
}
