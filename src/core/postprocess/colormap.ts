/**
 * 结果云图的颜色映射（核心领域层，阶段 11）。
 *
 * 采用经典 jet 彩虹色带（蓝 → 青 → 绿 → 黄 → 红），
 * 与 CAE 后处理习惯一致：红端为高值，蓝端为低值。
 * 本模块只做数值 → 颜色的纯计算，不依赖 Three.js 与 UI。
 */

/** RGB 分量（0 ~ 1）。 */
export type RgbColor = [number, number, number];

/** 色带端点：蓝（低值）到红（高值）。 */
const STOPS: { at: number; color: RgbColor }[] = [
  { at: 0.0, color: [0.0, 0.0, 0.5] },
  { at: 0.125, color: [0.0, 0.0, 1.0] },
  { at: 0.375, color: [0.0, 1.0, 1.0] },
  { at: 0.625, color: [1.0, 1.0, 0.0] },
  { at: 0.875, color: [1.0, 0.0, 0.0] },
  { at: 1.0, color: [0.5, 0.0, 0.0] },
];

/** 在两端点之间线性插值。 */
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * 把归一化数值 t（0 ~ 1）映射为颜色；越界值按端点截断。
 * 非有限输入按 0 处理。
 */
export function colorAt(t: number): RgbColor {
  const clamped = Number.isFinite(t) ? Math.min(1, Math.max(0, t)) : 0;
  for (let index = 0; index < STOPS.length - 1; index += 1) {
    const left = STOPS[index];
    const right = STOPS[index + 1];
    if (clamped <= right.at) {
      const span = right.at - left.at;
      const local = span > 0 ? (clamped - left.at) / span : 0;
      return [
        lerp(left.color[0], right.color[0], local),
        lerp(left.color[1], right.color[1], local),
        lerp(left.color[2], right.color[2], local),
      ];
    }
  }
  return [...STOPS[STOPS.length - 1].color] as RgbColor;
}

/**
 * 把实际数值映射为颜色；min == max（常量场）或数值非法时取色带中点。
 */
export function colorForValue(value: number, min: number, max: number): RgbColor {
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(min) ||
    !Number.isFinite(max) ||
    max - min <= 0
  ) {
    return colorAt(0.5);
  }
  return colorAt((value - min) / (max - min));
}

/** 把 RGB 转成 CSS 颜色字符串。 */
export function rgbToCss(color: RgbColor): string {
  const to255 = (channel: number): number => Math.round(Math.min(1, Math.max(0, channel)) * 255);
  return `rgb(${to255(color[0])}, ${to255(color[1])}, ${to255(color[2])})`;
}

/** 图例渐变的默认采样数。 */
export const LEGEND_SAMPLE_COUNT = 16;

/**
 * 生成图例渐变条的 CSS 线性渐变（自左向右：低值 → 高值）。
 */
export function buildLegendGradient(sampleCount = LEGEND_SAMPLE_COUNT): string {
  const samples: string[] = [];
  for (let index = 0; index < sampleCount; index += 1) {
    const t = index / (sampleCount - 1);
    samples.push(rgbToCss(colorAt(t)));
  }
  // 渐变端点显式重复首尾颜色，避免某些渲染器对首尾透明度的处理差异。
  return `linear-gradient(to right, ${samples.join(', ')})`;
}

/** 图例刻度项：数值与归一化位置（0 ~ 1）。 */
export interface LegendTick {
  value: number;
  position: number;
}

/**
 * 生成图例刻度；min == max 时只返回单个中点刻度。
 * 刻度数包含两端，实际数量可能因取整而略有出入。
 */
export function buildLegendTicks(min: number, max: number, count = 5): LegendTick[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return [];
  }
  if (max - min <= 0) {
    return [{ value: min, position: 0.5 }];
  }
  const safeCount = Math.max(2, Math.round(count));
  const ticks: LegendTick[] = [];
  for (let index = 0; index < safeCount; index += 1) {
    const position = index / (safeCount - 1);
    ticks.push({ value: lerp(min, max, position), position });
  }
  return ticks;
}
