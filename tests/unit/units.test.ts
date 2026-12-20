import { describe, expect, it } from 'vitest';
import {
  areaAlternatives,
  convertArea,
  convertDensity,
  convertLength,
  convertMass,
  convertVolume,
  densityAlternatives,
  formatMeasurement,
  massAlternatives,
  volumeAlternatives,
} from '../../src/core/units';

describe('单位换算', () => {
  it('长度换算覆盖毫米、厘米、米与英寸', () => {
    expect(convertLength(1, 'mm', 'cm')).toBeCloseTo(0.1, 12);
    expect(convertLength(1, 'm', 'mm')).toBe(1000);
    expect(convertLength(1, 'in', 'mm')).toBeCloseTo(25.4, 12);
    expect(convertLength(100, 'mm', 'mm')).toBe(100);
  });

  it('体积换算：150000 mm³ 等于 150 cm³', () => {
    expect(convertVolume(150000, 'mm3', 'cm3')).toBeCloseTo(150, 10);
    expect(convertVolume(150, 'cm3', 'mm3')).toBeCloseTo(150000, 10);
    expect(convertVolume(1, 'm3', 'mm3')).toBe(1e9);
    expect(convertVolume(1, 'l', 'cm3')).toBeCloseTo(1000, 10);
  });

  it('面积换算：19000 mm² 等于 190 cm²', () => {
    expect(convertArea(19000, 'mm2', 'cm2')).toBeCloseTo(190, 10);
    expect(convertArea(1, 'm2', 'mm2')).toBe(1e6);
  });

  it('质量换算：1177.5 g 等于 1.1775 kg', () => {
    expect(convertMass(1177.5, 'g', 'kg')).toBeCloseTo(1.1775, 12);
    expect(convertMass(1, 't', 'kg')).toBe(1000);
    expect(convertMass(1, 'kg', 'g')).toBeCloseTo(1000, 10);
  });

  it('密度换算：7.85 g/cm³ 等于 7850 kg/m³', () => {
    expect(convertDensity(7.85, 'g/cm3', 'kg/m3')).toBeCloseTo(7850, 10);
    expect(convertDensity(7850, 'kg/m3', 'g/cm3')).toBeCloseTo(7.85, 10);
  });

  it('非有限数值明确报错而不是静默返回 0', () => {
    expect(() => convertVolume(Number.NaN, 'mm3', 'cm3')).toThrow(/有限/);
    expect(() => convertMass(Number.POSITIVE_INFINITY, 'g', 'kg')).toThrow(/有限/);
  });

  it('备选单位按量级挑选并保留符号', () => {
    expect(volumeAlternatives(150000)).toContainEqual({ value: 150, unit: 'cm³' });
    expect(areaAlternatives(19000)).toContainEqual({ value: 190, unit: 'cm²' });
    expect(massAlternatives(1.1775)).toContainEqual({ value: 1177.5, unit: 'g' });
    const density = densityAlternatives(7.85);
    expect(density).toHaveLength(1);
    expect(density[0].unit).toBe('kg/m³');
    expect(density[0].value).toBeCloseTo(7850, 9);
  });

  it('测量值格式化去掉多余的 0 并对极端值使用科学计数法', () => {
    expect(formatMeasurement(150000)).toBe('150000');
    expect(formatMeasurement(1177.5)).toBe('1177.5');
    expect(formatMeasurement(1.17750001)).toBe('1.1775');
    expect(formatMeasurement(0)).toBe('0');
    expect(formatMeasurement(1e9)).toContain('e+');
    expect(formatMeasurement(Number.NaN)).toBe('-');
  });
});
