import { describe, expect, it } from 'vitest';
import {
  buildLegendGradient,
  buildLegendTicks,
  colorAt,
  colorForValue,
  rgbToCss,
} from '../../src/core/postprocess/colormap';

describe('colormap', () => {
  it('端点颜色符合蓝低红高的约定', () => {
    const low = colorAt(0);
    const high = colorAt(1);
    // 低值：蓝色通道最强。
    expect(low[2]).toBeGreaterThan(low[0]);
    // 高值：红色通道最强。
    expect(high[0]).toBeGreaterThan(high[2]);
    expect(colorAt(-1)).toEqual(colorAt(0));
    expect(colorAt(2)).toEqual(colorAt(1));
  });

  it('非有限输入按 0 处理，不抛出异常', () => {
    expect(() => colorAt(Number.NaN)).not.toThrow();
    expect(colorAt(Number.NaN)).toEqual(colorAt(0));
  });

  it('常量场（min == max）取色带中点', () => {
    expect(colorForValue(5, 5, 5)).toEqual(colorAt(0.5));
    expect(colorForValue(Number.NaN, 0, 1)).toEqual(colorAt(0.5));
  });

  it('数值映射符合蓝低红高的端点约定', () => {
    const min = 0;
    const max = 100;
    const low = colorForValue(0, min, max);
    const high = colorForValue(100, min, max);
    // 低值偏蓝、高值偏红（CAE 后处理惯例）。
    expect(low[2]).toBeGreaterThan(low[0]);
    expect(high[0]).toBeGreaterThan(high[2]);
  });

  it('CSS 颜色字符串与渐变条可生成', () => {
    expect(rgbToCss([1, 0, 0])).toBe('rgb(255, 0, 0)');
    const gradient = buildLegendGradient();
    expect(gradient.startsWith('linear-gradient(to right,')).toBe(true);
    // 16 个采样点 → 16 个 rgb() 颜色。
    expect(gradient.match(/rgb\(/g)?.length).toBe(16);
  });

  it('图例刻度覆盖两端，常量场返回中点', () => {
    const ticks = buildLegendTicks(0, 10, 5);
    expect(ticks).toHaveLength(5);
    expect(ticks[0].value).toBe(0);
    expect(ticks[ticks.length - 1].value).toBe(10);
    expect(ticks[0].position).toBe(0);
    expect(ticks[ticks.length - 1].position).toBe(1);

    const constant = buildLegendTicks(7, 7);
    expect(constant).toEqual([{ value: 7, position: 0.5 }]);
  });
});
