/**
 * 单位换算模块（核心领域层，纯函数）。
 *
 * 全软件只有这一处知道长度、体积、面积、质量与密度之间的换算关系，
 * 避免不同模块各写一份换算表而出现单位混乱。
 *
 * 基准单位（内部计算一律使用）：
 * - 长度：mm
 * - 面积：mm²
 * - 体积：mm³
 * - 质量：kg
 * - 密度：g/cm³
 *
 * 约定：
 * - 换算函数不做单位混用检查，调用方必须显式给出源单位与目标单位；
 * - 任何非法单位都会抛出错误，不做静默降级。
 */

import type { LengthUnit, MassUnit } from '../types/document';

/** 面积单位（基准 mm²）。 */
export const AREA_UNITS = ['mm2', 'cm2', 'm2'] as const;
export type AreaUnit = (typeof AREA_UNITS)[number];

/** 体积单位（基准 mm³）。 */
export const VOLUME_UNITS = ['mm3', 'cm3', 'm3', 'l'] as const;
export type VolumeUnit = (typeof VOLUME_UNITS)[number];

/** 密度单位（基准 g/cm³）。 */
export const DENSITY_UNITS = ['g/cm3', 'kg/m3'] as const;
export type DensityUnit = (typeof DENSITY_UNITS)[number];

/** 单位展示信息。 */
export interface UnitInfo {
  /** 符号，如 mm³。 */
  symbol: string;
  /** 中文名称，如 立方毫米。 */
  label: string;
}

/** 长度单位展示信息。 */
export const LENGTH_UNIT_INFO: Record<LengthUnit, UnitInfo> = {
  mm: { symbol: 'mm', label: '毫米' },
  cm: { symbol: 'cm', label: '厘米' },
  m: { symbol: 'm', label: '米' },
  in: { symbol: 'in', label: '英寸' },
};

/** 面积单位展示信息。 */
export const AREA_UNIT_INFO: Record<AreaUnit, UnitInfo> = {
  mm2: { symbol: 'mm²', label: '平方毫米' },
  cm2: { symbol: 'cm²', label: '平方厘米' },
  m2: { symbol: 'm²', label: '平方米' },
};

/** 体积单位展示信息。 */
export const VOLUME_UNIT_INFO: Record<VolumeUnit, UnitInfo> = {
  mm3: { symbol: 'mm³', label: '立方毫米' },
  cm3: { symbol: 'cm³', label: '立方厘米' },
  m3: { symbol: 'm³', label: '立方米' },
  l: { symbol: 'L', label: '升' },
};

/** 质量单位展示信息。 */
export const MASS_UNIT_INFO: Record<MassUnit, UnitInfo> = {
  kg: { symbol: 'kg', label: '千克' },
  g: { symbol: 'g', label: '克' },
  t: { symbol: 't', label: '吨' },
};

/** 密度单位展示信息。 */
export const DENSITY_UNIT_INFO: Record<DensityUnit, UnitInfo> = {
  'g/cm3': { symbol: 'g/cm³', label: '克每立方厘米' },
  'kg/m3': { symbol: 'kg/m³', label: '千克每立方米' },
};

/** 长度单位换算系数（到 mm）。 */
const LENGTH_FACTORS: Record<LengthUnit, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
};

/** 面积单位换算系数（到 mm²）。 */
const AREA_FACTORS: Record<AreaUnit, number> = {
  mm2: 1,
  cm2: 100,
  m2: 1_000_000,
};

/** 体积单位换算系数（到 mm³）。 */
const VOLUME_FACTORS: Record<VolumeUnit, number> = {
  mm3: 1,
  cm3: 1000,
  m3: 1_000_000_000,
  l: 1_000_000,
};

/** 质量单位换算系数（到 kg）。 */
const MASS_FACTORS: Record<MassUnit, number> = {
  kg: 1,
  g: 0.001,
  t: 1000,
};

/** 密度单位换算系数（到 g/cm³）。 */
const DENSITY_FACTORS: Record<DensityUnit, number> = {
  'g/cm3': 1,
  'kg/m3': 0.001,
};

function convert(
  value: number,
  fromFactor: number,
  toFactor: number,
  from: string,
  to: string,
): number {
  if (!Number.isFinite(value)) {
    throw new Error(`单位换算的数值必须有限，收到：${String(value)}`);
  }
  if (!Number.isFinite(fromFactor) || !Number.isFinite(toFactor)) {
    throw new Error(`未知的单位：${from} → ${to}`);
  }
  return (value * fromFactor) / toFactor;
}

/** 长度换算。 */
export function convertLength(value: number, from: LengthUnit, to: LengthUnit): number {
  return convert(value, LENGTH_FACTORS[from], LENGTH_FACTORS[to], from, to);
}

/** 面积换算。 */
export function convertArea(value: number, from: AreaUnit, to: AreaUnit): number {
  return convert(value, AREA_FACTORS[from], AREA_FACTORS[to], from, to);
}

/** 体积换算。 */
export function convertVolume(value: number, from: VolumeUnit, to: VolumeUnit): number {
  return convert(value, VOLUME_FACTORS[from], VOLUME_FACTORS[to], from, to);
}

/** 质量换算。 */
export function convertMass(value: number, from: MassUnit, to: MassUnit): number {
  return convert(value, MASS_FACTORS[from], MASS_FACTORS[to], from, to);
}

/** 密度换算。 */
export function convertDensity(value: number, from: DensityUnit, to: DensityUnit): number {
  return convert(value, DENSITY_FACTORS[from], DENSITY_FACTORS[to], from, to);
}

/**
 * 把测量值格式化为便于阅读的文本。
 *
 * - 常规数值保留最多 4 位小数并去掉多余的 0；
 * - 极大或极小的数值改用科学计数法，避免界面出现一长串数字。
 */
export function formatMeasurement(value: number, digits = 4): string {
  if (!Number.isFinite(value)) {
    return '-';
  }
  if (value === 0) {
    return '0';
  }
  const magnitude = Math.abs(value);
  if (magnitude >= 1e7 || magnitude < 1e-4) {
    return value.toExponential(3);
  }
  const fixed = value.toFixed(digits);
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
}

/** 测量值 + 单位的组合文本。 */
export function formatWithUnit(value: number, unit: string, digits = 4): string {
  return `${formatMeasurement(value, digits)} ${unit}`;
}

/** 带单位的换算结果。 */
export interface Measurement {
  value: number;
  unit: string;
}

/**
 * 备选单位的取值区间。
 *
 * 下限 0.1：小于该值的换算结果（如 0.0001 m³）没有阅读价值；
 * 上限 1e6：大于该值时应改用更大的单位，避免出现一长串零。
 */
const ALTERNATIVE_MIN = 0.1;
const ALTERNATIVE_MAX = 1e6;

/** 判断换算后的数值是否适合作为备选单位展示。 */
function isReadableAlternative(value: number): boolean {
  return Number.isFinite(value) && value >= ALTERNATIVE_MIN && value < ALTERNATIVE_MAX;
}

/**
 * 体积的备选单位。
 *
 * 主值使用基准单位 mm³，备选值按量级挑选可读性更好的单位，
 * 例如 150000 mm³ 附带 150 cm³。
 */
export function volumeAlternatives(volumeMm3: number): Measurement[] {
  const result: Measurement[] = [];
  const candidates: VolumeUnit[] = ['cm3', 'm3', 'l'];
  for (const unit of candidates) {
    const value = convertVolume(volumeMm3, 'mm3', unit);
    if (isReadableAlternative(value)) {
      result.push({ value, unit: VOLUME_UNIT_INFO[unit].symbol });
    }
  }
  return result;
}

/** 面积的备选单位（主值 mm²）。 */
export function areaAlternatives(areaMm2: number): Measurement[] {
  const result: Measurement[] = [];
  for (const unit of ['cm2', 'm2'] as AreaUnit[]) {
    const value = convertArea(areaMm2, 'mm2', unit);
    if (isReadableAlternative(value)) {
      result.push({ value, unit: AREA_UNIT_INFO[unit].symbol });
    }
  }
  return result;
}

/** 质量的备选单位（主值 kg）。 */
export function massAlternatives(massKg: number): Measurement[] {
  const result: Measurement[] = [];
  for (const unit of ['g', 't'] as MassUnit[]) {
    const value = convertMass(massKg, 'kg', unit);
    if (isReadableAlternative(value)) {
      result.push({ value, unit: MASS_UNIT_INFO[unit].symbol });
    }
  }
  return result;
}

/** 密度的备选单位（主值 g/cm³）。 */
export function densityAlternatives(densityGCm3: number): Measurement[] {
  const result: Measurement[] = [];
  const value = convertDensity(densityGCm3, 'g/cm3', 'kg/m3');
  if (isReadableAlternative(value)) {
    result.push({ value, unit: DENSITY_UNIT_INFO['kg/m3'].symbol });
  }
  return result;
}
