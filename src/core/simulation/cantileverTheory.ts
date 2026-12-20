/**
 * 悬臂梁经典解析解基准（阶段 10 求解验证用）。
 *
 * 模型：一端完全固定、自由端承受集中力 F 的矩形截面梁。
 * 采用 Euler–Bernoulli 小变形梁理论：
 *   I = b h³ / 12
 *   δ_tip = F L³ / (3 E I)
 *   σ_max = M c / I = 6 F L / (b h²)
 *
 * 其中 h 沿载荷方向，b 为截面另一方向宽度。该解析解只用于校验趋势与量级，
 * 有限元结果会因剪切变形、固定端局部效应和网格离散而与解析解有偏差。
 */

export interface CantileverTheoryInput {
  /** 自由端集中力，N。 */
  force: number;
  /** 梁长度（沿轴线），mm。 */
  length: number;
  /** 截面宽度（垂直于载荷方向），mm。 */
  width: number;
  /** 截面高度（沿载荷方向），mm。 */
  height: number;
  /** 弹性模量，MPa。 */
  youngModulus: number;
}

export interface CantileverTheoryResult {
  /** 截面对中性轴的惯性矩，mm⁴。 */
  secondMoment: number;
  /** 自由端挠度绝对值，mm。 */
  tipDeflection: number;
  /** 固定端最大弯曲应力绝对值，MPa。 */
  maxBendingStress: number;
}

/** 计算悬臂梁解析解；非法参数返回 null，避免生成无意义基准。 */
export function cantileverTheory(input: CantileverTheoryInput): CantileverTheoryResult | null {
  const { force, length, width, height, youngModulus } = input;
  if (!(force > 0) || !(length > 0) || !(width > 0) || !(height > 0) || !(youngModulus > 0)) {
    return null;
  }
  const secondMoment = (width * height ** 3) / 12;
  return {
    secondMoment,
    tipDeflection: (force * length ** 3) / (3 * youngModulus * secondMoment),
    maxBendingStress: (6 * force * length) / (width * height ** 2),
  };
}

/** 相对误差：|数值解 - 解析解| / |解析解|。解析解为 0 时返回 Infinity。 */
export function relativeError(numerical: number, reference: number): number {
  if (reference === 0) {
    return Number.isFinite(numerical) && numerical === 0 ? 0 : Number.POSITIVE_INFINITY;
  }
  return Math.abs(numerical - reference) / Math.abs(reference);
}
