/**
 * 草图约束求解器（核心领域层，纯 TypeScript 实现，不依赖任何第三方库）。
 *
 * 职责：把「几何实体 + 约束」描述的草图解算成一组满足约束的坐标。
 *
 * 求解模型：
 * - 变量展开：直线 4 个未知数（start.x、start.y、end.x、end.y），
 *   圆 3 个（center.x、center.y、radius），矩形 4 个（corner.x、corner.y、width、height）；
 * - 残差方程：每条约束展开成 1~2 条方程，残差为 0 表示该约束被满足；
 * - 数值方法：Levenberg–Marquardt（带阻尼的高斯-牛顿）+ 中心差分数值雅可比。
 *
 * 约定：
 * - 求解器不修改输入草图，输出始终是深拷贝；
 * - 非法约束（缺参数、引用不存在的实体）不抛异常，只在 unsatisfied 中说明；
 * - reference 约束不参与求解，残差超差时以「参考尺寸，未参与求解」提示；
 * - disabled 约束完全不参与求解，也不算未满足；
 * - 半径 / 宽高在求解过程中必须保持为正，非正值一律钳制到 1e-3。
 */

import {
  SKETCH_CONSTRAINT_LABELS,
  createSketchConstraintId,
  parsePointRef,
  type SketchConstraint,
  type SketchData,
  type SketchEntity,
  type SketchPoint,
} from './types';

/** 求解选项。 */
export interface SketchSolveOptions {
  /** 残差收敛容差（默认 1e-6，单位与草图坐标一致：mm 或 °）。 */
  tolerance?: number;
  /** 最大迭代次数（默认 50）。 */
  maxIterations?: number;
  /** 阻尼初值（Levenberg–Marquardt，默认 1e-3）。 */
  damping?: number;
}

/** 草图求解结果。 */
export interface SketchSolveResult {
  /** 是否收敛（最大残差 <= tolerance）。 */
  converged: boolean;
  /** 实际迭代次数。 */
  iterations: number;
  /** 求解后的最大残差。 */
  maxResidual: number;
  /** 未满足（残差超差）的约束说明数组，为空表示全部满足。 */
  unsatisfied: string[];
  /** 求解后的草图数据副本（原始输入不得被就地修改）。 */
  sketch: SketchData;
}

/**
 * 固定点约束。
 *
 * SketchConstraint 本身没有「被固定点的目标坐标」字段，
 * 这里用交叉类型扩展记录它，避免修改共享的草图类型定义。
 */
export interface FixConstraint extends SketchConstraint {
  /** 被固定点的目标坐标（约束创建时的坐标）。 */
  fixedPoint: SketchPoint;
}

/** 默认残差容差。 */
const DEFAULT_TOLERANCE = 1e-6;
/** 默认最大迭代次数。 */
const DEFAULT_MAX_ITERATIONS = 50;
/** 默认 LM 阻尼初值。 */
const DEFAULT_DAMPING = 1e-3;
/** LM 阻尼下限。 */
const MIN_DAMPING = 1e-12;
/** LM 阻尼上限。 */
const MAX_DAMPING = 1e12;
/** 单次迭代内允许的最大重试次数。 */
const MAX_INNER_ATTEMPTS = 12;
/** 半径 / 宽高的正数下限。 */
const MIN_POSITIVE_SIZE = 1e-3;
/** 角度残差换算系数：弧度 → 度。 */
const RAD_TO_DEG = 180 / Math.PI;

/** 残差方程：入参为当前变量向量，返回该约束在该方程上的残差。 */
type ResidualEquation = (x: number[]) => number;

/** 草图求解上下文：变量展开后的索引信息。 */
interface SketchContext {
  /** 实体 ID → 实体。 */
  entities: Map<string, SketchEntity>;
  /** 实体 ID → 该实体第一个变量的下标。 */
  starts: Map<string, number>;
  /** 初值（求解前的草图坐标 / 半径 / 宽高）。 */
  initial: number[];
  /** 每个变量是否必须保持为正（半径 / 宽高）。 */
  positive: boolean[];
}

/** 编译后的约束：可直接求值的一组残差方程。 */
interface CompiledConstraint {
  /** 原始约束。 */
  constraint: SketchConstraint;
  /** 中文名称（如「距离」）。 */
  label: string;
  /** 参与者描述（如 line-1.start↔line-2.end）。 */
  participants: string;
  /** 残差单位（mm / ° / 空串表示无量纲）。 */
  unit: string;
  /** 残差缩放系数（角度用 180/π 换算成度）。 */
  scale: number;
  /** 残差方程（未缩放）。 */
  equations: ResidualEquation[];
  /** 非法原因（非空表示该约束不产生方程）。 */
  invalidReason: string | null;
  /** 是否参与求解。 */
  active: boolean;
  /** 是否为参考尺寸。 */
  reference: boolean;
  /** 是否已禁用。 */
  disabled: boolean;
  /** 被固定点约束钉住的变量（仅固定点约束会产生）。 */
  pins: Pin[];
}

/** 被固定点约束钉住的变量。 */
interface Pin {
  /** 变量下标。 */
  index: number;
  /** 目标坐标。 */
  target: number;
}

/** 点引用的解析结果。 */
type PointResolution =
  { ok: true; indices: [number, number]; initial: SketchPoint } | { ok: false; reason: string };

/** 正规方程 (JᵀJ, Jᵀr)。 */
interface NormalEquations {
  matrix: number[][];
  gradient: number[];
}

/** LM 求解的最终状态。 */
interface LmOutcome {
  x: number[];
  iterations: number;
  maxResidual: number;
}

/**
 * 生成一条固定点约束：记录该点当前坐标作为目标值。
 *
 * 目标坐标存放在约束的 fixedPoint 扩展字段上，
 * 求解器会据此把该点钉在原位。
 */
export function createFixConstraint(
  entityId: string,
  pointKey: 'start' | 'end' | 'center' | 'corner',
  current: SketchPoint,
): SketchConstraint {
  const constraint: FixConstraint = {
    id: createSketchConstraintId(),
    kind: 'fix',
    entities: [entityId],
    points: [`${entityId}.${pointKey}`],
    fixedPoint: { x: current.x, y: current.y },
  };
  return constraint;
}

/**
 * 求解草图约束。
 *
 * 输入非法（缺参数、引用不存在的实体）时返回 converged=false，
 * 并在 unsatisfied 中给出原因，绝不抛异常。
 */
export function solveSketch(
  sketch: SketchData,
  options: SketchSolveOptions = {},
): SketchSolveResult {
  const tolerance = normalizeTolerance(options.tolerance);
  const maxIterations = normalizeMaxIterations(options.maxIterations);
  const damping = normalizeDamping(options.damping);

  if (!sketch || !Array.isArray(sketch.entities) || !Array.isArray(sketch.constraints)) {
    return {
      converged: false,
      iterations: 0,
      maxResidual: 0,
      unsatisfied: ['无效草图数据：缺少 entities 或 constraints'],
      sketch: { plane: 'xy', entities: [], constraints: [] },
    };
  }

  const ctx = buildContext(sketch);
  const compiled = sketch.constraints.map((constraint) => compileConstraint(ctx, constraint));
  const hasInvalid = compiled.some((item) => item.invalidReason !== null);

  // 只有参与求解的约束（未禁用、未参考、未非法）才进入方程组。
  const equations: ResidualEquation[] = [];
  for (const item of compiled) {
    if (!item.active) {
      continue;
    }
    for (const equation of item.equations) {
      const scale = item.scale;
      equations.push(scale === 1 ? equation : (x) => scale * equation(x));
    }
  }

  // 参与求解的固定点：迭代后把被固定变量钉回目标坐标。
  const pins: Pin[] = [];
  for (const item of compiled) {
    if (item.active) {
      pins.push(...item.pins);
    }
  }

  let values = [...ctx.initial];
  let iterations = 0;
  let maxResidual = 0;
  if (equations.length > 0) {
    const outcome = runLevenbergMarquardt(
      equations,
      values,
      ctx.positive,
      pins,
      tolerance,
      maxIterations,
      damping,
    );
    values = outcome.x;
    iterations = outcome.iterations;
    maxResidual = outcome.maxResidual;
  }

  const solved = writeBack(cloneSketch(sketch), ctx, values);

  const unsatisfied: string[] = [];
  for (const item of compiled) {
    if (item.disabled) {
      continue;
    }
    if (item.invalidReason !== null) {
      unsatisfied.push(`无效约束（${item.constraint.id}）：${item.invalidReason}`);
      continue;
    }
    const residual = maxAbs(item.equations.map((equation) => item.scale * equation(values)));
    if (residual > tolerance) {
      unsatisfied.push(formatUnsatisfied(item, residual));
    }
  }

  return {
    converged: hasInvalid ? false : maxResidual <= tolerance,
    iterations,
    maxResidual,
    unsatisfied,
    sketch: solved,
  };
}

/**
 * 计算单个约束当前的残差（未收敛时用于高亮）。
 *
 * 返回 null 表示约束无法评估（缺参数、引用不存在的实体等）。
 */
export function evaluateConstraint(
  sketch: SketchData,
  constraint: SketchConstraint,
): number | null {
  if (!sketch || !Array.isArray(sketch.entities) || !constraint) {
    return null;
  }
  const ctx = buildContext(sketch);
  const compiled = compileConstraint(ctx, constraint);
  if (compiled.invalidReason !== null || compiled.equations.length === 0) {
    return null;
  }
  let residual = 0;
  for (const equation of compiled.equations) {
    const value = compiled.scale * equation(ctx.initial);
    if (!Number.isFinite(value)) {
      return null;
    }
    residual = Math.max(residual, Math.abs(value));
  }
  return residual;
}

/* ------------------------------------------------------------------ */
/* 内部实现                                                             */
/* ------------------------------------------------------------------ */

/** 把实体展开成变量向量，并记录每个变量的归属与正数约束。 */
function buildContext(sketch: SketchData): SketchContext {
  const entities = new Map<string, SketchEntity>();
  const starts = new Map<string, number>();
  const initial: number[] = [];
  const positive: boolean[] = [];
  for (const entity of sketch.entities) {
    entities.set(entity.id, entity);
    starts.set(entity.id, initial.length);
    switch (entity.kind) {
      case 'line':
        initial.push(entity.start.x, entity.start.y, entity.end.x, entity.end.y);
        positive.push(false, false, false, false);
        break;
      case 'circle':
        initial.push(entity.center.x, entity.center.y, entity.radius);
        positive.push(false, false, true);
        break;
      case 'rectangle':
        initial.push(entity.corner.x, entity.corner.y, entity.width, entity.height);
        positive.push(false, false, true, true);
        break;
    }
  }
  return { entities, starts, initial, positive };
}

/** 解析点引用（entityId.pointKey），失败时给出可读原因。 */
function resolvePoint(ctx: SketchContext, reference: string): PointResolution {
  const parsed = parsePointRef(reference);
  if (!parsed) {
    return { ok: false, reason: `点引用格式非法：${reference}` };
  }
  const entity = ctx.entities.get(parsed.entityId);
  const base = ctx.starts.get(parsed.entityId);
  if (!entity || base === undefined) {
    return { ok: false, reason: `引用了不存在的实体：${parsed.entityId}` };
  }
  let indices: [number, number] | null = null;
  if (entity.kind === 'line') {
    if (parsed.pointKey === 'start') {
      indices = [base, base + 1];
    } else if (parsed.pointKey === 'end') {
      indices = [base + 2, base + 3];
    }
  } else if (entity.kind === 'circle' && parsed.pointKey === 'center') {
    indices = [base, base + 1];
  } else if (entity.kind === 'rectangle' && parsed.pointKey === 'corner') {
    indices = [base, base + 1];
  }
  if (!indices) {
    return { ok: false, reason: `实体 ${parsed.entityId} 上不存在 ${parsed.pointKey} 点` };
  }
  return {
    ok: true,
    indices,
    initial: { x: ctx.initial[indices[0]], y: ctx.initial[indices[1]] },
  };
}

/** 判断约束是否为带目标坐标的固定点约束。 */
function isFixConstraint(constraint: SketchConstraint): constraint is FixConstraint {
  const candidate = constraint as Partial<FixConstraint>;
  const fixed = candidate.fixedPoint;
  return (
    fixed !== undefined &&
    typeof fixed.x === 'number' &&
    typeof fixed.y === 'number' &&
    Number.isFinite(fixed.x) &&
    Number.isFinite(fixed.y)
  );
}

/** 参与者描述：优先用点引用，其次用实体 ID。 */
function participantsOf(constraint: SketchConstraint): string {
  const points = constraint.points ?? [];
  if (points.length > 0) {
    return points.join('↔');
  }
  return constraint.entities.join('↔');
}

/** 把一条约束编译成残差方程；参数缺失或引用非法时返回无效约束。 */
function compileConstraint(ctx: SketchContext, constraint: SketchConstraint): CompiledConstraint {
  const label = SKETCH_CONSTRAINT_LABELS[constraint.kind];
  const disabled = constraint.disabled === true;
  const reference = constraint.reference === true;

  const make = (
    participants: string,
    unit: string,
    equations: ResidualEquation[],
    scale = 1,
  ): CompiledConstraint => ({
    constraint,
    label,
    participants,
    unit,
    scale,
    equations,
    invalidReason: null,
    reference,
    disabled,
    pins: [],
    active: !disabled && !reference && equations.length > 0,
  });

  const fail = (reason: string): CompiledConstraint => ({
    constraint,
    label,
    participants: participantsOf(constraint),
    unit: '',
    scale: 1,
    equations: [],
    invalidReason: reason,
    reference,
    disabled,
    pins: [],
    active: false,
  });

  switch (constraint.kind) {
    case 'coincident': {
      const refs = constraint.points ?? [];
      if (refs.length < 2) {
        return fail('缺少参数（重合约束需要两个点引用）');
      }
      const first = resolvePoint(ctx, refs[0]);
      const second = resolvePoint(ctx, refs[1]);
      if (!first.ok) {
        return fail(`缺少参数（${first.reason}）`);
      }
      if (!second.ok) {
        return fail(`缺少参数（${second.reason}）`);
      }
      const a = first.indices;
      const b = second.indices;
      return make(`${refs[0]}↔${refs[1]}`, 'mm', [
        (x) => x[a[0]] - x[b[0]],
        (x) => x[a[1]] - x[b[1]],
      ]);
    }

    case 'horizontal': {
      const entityId = constraint.entities[0];
      const entity = entityId ? ctx.entities.get(entityId) : undefined;
      const base = entityId ? ctx.starts.get(entityId) : undefined;
      if (!entity || base === undefined) {
        return fail(`缺少参数（引用了不存在的实体：${entityId ?? '未指定'}）`);
      }
      if (entity.kind !== 'line') {
        return fail(`缺少参数（水平约束需要一条直线，实体 ${entity.id} 是${entity.kind}）`);
      }
      return make(entity.id, 'mm', [(x) => x[base + 3] - x[base + 1]]);
    }

    case 'vertical': {
      const entityId = constraint.entities[0];
      const entity = entityId ? ctx.entities.get(entityId) : undefined;
      const base = entityId ? ctx.starts.get(entityId) : undefined;
      if (!entity || base === undefined) {
        return fail(`缺少参数（引用了不存在的实体：${entityId ?? '未指定'}）`);
      }
      if (entity.kind !== 'line') {
        return fail(`缺少参数（垂直约束需要一条直线，实体 ${entity.id} 是${entity.kind}）`);
      }
      return make(entity.id, 'mm', [(x) => x[base + 2] - x[base]]);
    }

    case 'parallel':
    case 'perpendicular': {
      const isParallel = constraint.kind === 'parallel';
      const kindLabel = isParallel ? '平行' : '垂直相交';
      const firstId = constraint.entities[0];
      const secondId = constraint.entities[1];
      const first = firstId ? ctx.entities.get(firstId) : undefined;
      const second = secondId ? ctx.entities.get(secondId) : undefined;
      const firstBase = firstId ? ctx.starts.get(firstId) : undefined;
      const secondBase = secondId ? ctx.starts.get(secondId) : undefined;
      if (
        !first ||
        !second ||
        firstBase === undefined ||
        secondBase === undefined ||
        first.kind !== 'line' ||
        second.kind !== 'line'
      ) {
        return fail(`缺少参数（${kindLabel}约束需要两条直线）`);
      }
      const equation: ResidualEquation = (x) => {
        const d1 = directionOf(x, firstBase);
        const d2 = directionOf(x, secondBase);
        const denominator = Math.hypot(d1.dx, d1.dy) * Math.hypot(d2.dx, d2.dy);
        if (denominator === 0) {
          // 退化直线（长度为 0）不参与该方程。
          return 0;
        }
        if (isParallel) {
          return (d1.dx * d2.dy - d1.dy * d2.dx) / denominator;
        }
        return (d1.dx * d2.dx + d1.dy * d2.dy) / denominator;
      };
      return make(`${first.id}↔${second.id}`, '', [equation]);
    }

    case 'equal': {
      const firstId = constraint.entities[0];
      const secondId = constraint.entities[1];
      const first = firstId ? ctx.entities.get(firstId) : undefined;
      const second = secondId ? ctx.entities.get(secondId) : undefined;
      const firstBase = firstId ? ctx.starts.get(firstId) : undefined;
      const secondBase = secondId ? ctx.starts.get(secondId) : undefined;
      if (
        !first ||
        !second ||
        firstBase === undefined ||
        secondBase === undefined ||
        first.kind !== 'circle' ||
        second.kind !== 'circle'
      ) {
        return fail('缺少参数（相等约束需要两个圆）');
      }
      return make(`${first.id}↔${second.id}`, 'mm', [(x) => x[firstBase + 2] - x[secondBase + 2]]);
    }

    case 'distance': {
      const refs = constraint.points ?? [];
      const value = constraint.value;
      if (refs.length < 2) {
        return fail('缺少参数（距离约束需要两个点引用）');
      }
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return fail('缺少参数（距离约束需要 value）');
      }
      const first = resolvePoint(ctx, refs[0]);
      const second = resolvePoint(ctx, refs[1]);
      if (!first.ok) {
        return fail(`缺少参数（${first.reason}）`);
      }
      if (!second.ok) {
        return fail(`缺少参数（${second.reason}）`);
      }
      const a = first.indices;
      const b = second.indices;
      return make(`${refs[0]}↔${refs[1]}`, 'mm', [
        (x) => Math.hypot(x[a[0]] - x[b[0]], x[a[1]] - x[b[1]]) - value,
      ]);
    }

    case 'radius':
    case 'diameter': {
      const isRadius = constraint.kind === 'radius';
      const kindLabel = isRadius ? '半径' : '直径';
      const entityId = constraint.entities[0];
      const entity = entityId ? ctx.entities.get(entityId) : undefined;
      const base = entityId ? ctx.starts.get(entityId) : undefined;
      if (!entity || base === undefined) {
        return fail(`缺少参数（引用了不存在的实体：${entityId ?? '未指定'}）`);
      }
      if (entity.kind !== 'circle') {
        return fail(`缺少参数（${kindLabel}约束需要一个圆，实体 ${entity.id} 是${entity.kind}）`);
      }
      const value = constraint.value;
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return fail(`缺少参数（${kindLabel}约束需要 value）`);
      }
      const equation: ResidualEquation = isRadius
        ? (x) => x[base + 2] - value
        : (x) => 2 * x[base + 2] - value;
      return make(entity.id, 'mm', [equation]);
    }
    case 'angle': {
      const firstId = constraint.entities[0];
      const secondId = constraint.entities[1];
      const first = firstId ? ctx.entities.get(firstId) : undefined;
      const second = secondId ? ctx.entities.get(secondId) : undefined;
      const firstBase = firstId ? ctx.starts.get(firstId) : undefined;
      const secondBase = secondId ? ctx.starts.get(secondId) : undefined;
      if (
        !first ||
        !second ||
        firstBase === undefined ||
        secondBase === undefined ||
        first.kind !== 'line' ||
        second.kind !== 'line'
      ) {
        return fail('缺少参数（角度约束需要两条直线）');
      }
      const value = constraint.value;
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return fail('缺少参数（角度约束需要 value）');
      }
      const target = (value * Math.PI) / 180;
      const equation: ResidualEquation = (x) => {
        const d1 = directionOf(x, firstBase);
        const d2 = directionOf(x, secondBase);
        const cross = d1.dx * d2.dy - d1.dy * d2.dx;
        const dot = d1.dx * d2.dx + d1.dy * d2.dy;
        // 无向夹角：atan2(|叉积|, 点积) 取 0 ~ π 弧度。
        return Math.atan2(Math.abs(cross), dot) - target;
      };
      // 残差按 180/π 换算成度，保证容差与报告单位一致（°）。
      return make(`${first.id}↔${second.id}`, '°', [equation], RAD_TO_DEG);
    }

    case 'fix': {
      const refs = constraint.points ?? [];
      if (refs.length < 1) {
        return fail('缺少参数（固定约束需要一个点引用）');
      }
      const point = resolvePoint(ctx, refs[0]);
      if (!point.ok) {
        return fail(`缺少参数（${point.reason}）`);
      }
      // 未记录目标坐标时退化为「求解前的初值」。
      const target = isFixConstraint(constraint) ? constraint.fixedPoint : point.initial;
      const index = point.indices;
      const compiled = make(refs[0], 'mm', [
        (x) => x[index[0]] - target.x,
        (x) => x[index[1]] - target.y,
      ]);
      // 固定点是硬约束：每步迭代后把该点钉回目标坐标，其他约束无法移动它。
      compiled.pins = [
        { index: index[0], target: target.x },
        { index: index[1], target: target.y },
      ];
      return compiled;
    }

    case 'pointOnEntity': {
      const refs = constraint.points ?? [];
      if (refs.length < 1) {
        return fail('缺少参数（点在线上约束需要一个点引用）');
      }
      const point = resolvePoint(ctx, refs[0]);
      if (!point.ok) {
        return fail(`缺少参数（${point.reason}）`);
      }
      const entityId = constraint.entities[0];
      const entity = entityId ? ctx.entities.get(entityId) : undefined;
      const base = entityId ? ctx.starts.get(entityId) : undefined;
      if (!entity || base === undefined) {
        return fail(`缺少参数（引用了不存在的实体：${entityId ?? '未指定'}）`);
      }
      if (entity.kind !== 'circle') {
        return fail(`缺少参数（点在线上约束需要一个圆，实体 ${entity.id} 是${entity.kind}）`);
      }
      const index = point.indices;
      return make(`${refs[0]}↔${entity.id}`, 'mm', [
        (x) => Math.hypot(x[index[0]] - x[base], x[index[1]] - x[base + 1]) - x[base + 2],
      ]);
    }

    default: {
      const exhaustive: never = constraint.kind;
      return fail(`不支持的约束类型：${String(exhaustive)}`);
    }
  }
}

/** 取直线方向向量（起点下标为 base，方向为 start → end）。 */
function directionOf(x: number[], base: number): { dx: number; dy: number } {
  return { dx: x[base + 2] - x[base], dy: x[base + 3] - x[base + 1] };
}

/** 格式化未满足约束的说明。 */
function formatUnsatisfied(compiled: CompiledConstraint, residual: number): string {
  const unit = compiled.unit ? ` ${compiled.unit}` : '';
  const text = `${compiled.label}约束（${compiled.participants}）残差 ${residual.toFixed(2)}${unit}`;
  return compiled.reference ? `${text}（参考尺寸，未参与求解）` : text;
}

/** 深拷贝草图数据，保留 fix 约束的 fixedPoint 扩展字段。 */
function cloneSketch(sketch: SketchData): SketchData {
  return {
    plane: sketch.plane,
    entities: sketch.entities.map((entity) => {
      switch (entity.kind) {
        case 'line':
          return { ...entity, start: { ...entity.start }, end: { ...entity.end } };
        case 'circle':
          return { ...entity, center: { ...entity.center } };
        case 'rectangle':
          return { ...entity, corner: { ...entity.corner } };
        default: {
          const exhaustive: never = entity;
          throw new Error(`不支持的草图实体：${String(exhaustive)}`);
        }
      }
    }),
    constraints: sketch.constraints.map((constraint) => {
      const copied: SketchConstraint = {
        ...constraint,
        entities: [...constraint.entities],
        points: constraint.points ? [...constraint.points] : undefined,
      };
      if (isFixConstraint(constraint)) {
        const fix: FixConstraint = { ...copied, fixedPoint: { ...constraint.fixedPoint } };
        return fix;
      }
      return copied;
    }),
  };
}

/** 把求解后的变量写回草图副本。 */
function writeBack(sketch: SketchData, ctx: SketchContext, x: number[]): SketchData {
  for (const entity of sketch.entities) {
    const base = ctx.starts.get(entity.id);
    if (base === undefined) {
      continue;
    }
    switch (entity.kind) {
      case 'line':
        entity.start = { x: x[base], y: x[base + 1] };
        entity.end = { x: x[base + 2], y: x[base + 3] };
        break;
      case 'circle':
        entity.center = { x: x[base], y: x[base + 1] };
        entity.radius = x[base + 2];
        break;
      case 'rectangle':
        entity.corner = { x: x[base], y: x[base + 1] };
        entity.width = x[base + 2];
        entity.height = x[base + 3];
        break;
    }
  }
  return sketch;
}

/**
 * Levenberg–Marquardt 迭代。
 *
 * 每次迭代：数值雅可比（中心差分）→ 正规方程 (JᵀJ + λ·diag(JᵀJ))·Δ = -Jᵀr
 * → 接受则 λ 减半、拒绝则 λ 加倍并重试同一迭代。
 *
 * 评价函数取残差平方和（最小二乘意义下「残差变小」），
 * 收敛判据仍是最大残差 |r|∞ <= tolerance；
 * 固定点约束是硬约束，每步迭代后立即把被固定变量钉回目标坐标。
 */
function runLevenbergMarquardt(
  equations: ResidualEquation[],
  initial: number[],
  positive: boolean[],
  pins: Pin[],
  tolerance: number,
  maxIterations: number,
  damping: number,
): LmOutcome {
  let x = [...initial];
  let residuals = evaluateResiduals(equations, x);
  let currentMax = maxAbs(residuals);
  let currentCost = sumSquares(residuals);
  let lambda = damping;
  let iterations = 0;

  while (iterations < maxIterations && currentMax > tolerance) {
    const jacobian = buildJacobian(equations, x, positive);
    const { matrix, gradient } = buildNormalEquations(jacobian, residuals);
    let accepted = false;
    for (let attempt = 0; attempt < MAX_INNER_ATTEMPTS; attempt++) {
      const step = solveDampedSystem(matrix, gradient, lambda);
      if (!step) {
        lambda = Math.min(lambda * 2, MAX_DAMPING);
        continue;
      }
      const candidate = applyStep(x, step, positive);
      // 固定点为硬约束：迭代后立即钉回目标坐标。
      applyPins(candidate, pins);
      const candidateResiduals = evaluateResiduals(equations, candidate);
      if (!isFiniteVector(candidateResiduals)) {
        lambda = Math.min(lambda * 2, MAX_DAMPING);
        continue;
      }
      const candidateMax = maxAbs(candidateResiduals);
      const candidateCost = sumSquares(candidateResiduals);
      if (candidateMax <= tolerance || candidateCost < currentCost) {
        x = candidate;
        residuals = candidateResiduals;
        currentMax = candidateMax;
        currentCost = candidateCost;
        lambda = Math.max(lambda / 2, MIN_DAMPING);
        accepted = true;
        break;
      }
      lambda = Math.min(lambda * 2, MAX_DAMPING);
    }
    if (!accepted) {
      // 连续多步都无法改进残差，保留当前最优结果。
      break;
    }
    iterations++;
  }

  return { x, iterations, maxResidual: currentMax };
}

/** 中心差分构造数值雅可比（m × n）。 */
function buildJacobian(
  equations: ResidualEquation[],
  x: number[],
  positive: boolean[],
): number[][] {
  const rows = equations.length;
  const columns = x.length;
  const jacobian: number[][] = Array.from({ length: rows }, () =>
    new Array<number>(columns).fill(0),
  );
  for (let column = 0; column < columns; column++) {
    const step = Math.max(1e-6, 1e-6 * Math.abs(x[column]));
    const plus = [...x];
    plus[column] += step;
    clampPositives(plus, positive);
    const minus = [...x];
    minus[column] -= step;
    clampPositives(minus, positive);
    const plusResiduals = evaluateResiduals(equations, plus);
    const minusResiduals = evaluateResiduals(equations, minus);
    for (let row = 0; row < rows; row++) {
      jacobian[row][column] = (plusResiduals[row] - minusResiduals[row]) / (2 * step);
    }
  }
  return jacobian;
}

/** 累加正规方程 JᵀJ 与 Jᵀr。 */
function buildNormalEquations(jacobian: number[][], residuals: number[]): NormalEquations {
  const rows = residuals.length;
  const columns = jacobian.length > 0 ? jacobian[0].length : 0;
  const matrix: number[][] = Array.from({ length: columns }, () =>
    new Array<number>(columns).fill(0),
  );
  const gradient: number[] = new Array<number>(columns).fill(0);
  for (let row = 0; row < rows; row++) {
    for (let i = 0; i < columns; i++) {
      const value = jacobian[row][i];
      if (value === 0) {
        continue;
      }
      gradient[i] += value * residuals[row];
      for (let j = i; j < columns; j++) {
        matrix[i][j] += value * jacobian[row][j];
      }
    }
  }
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < i; j++) {
      matrix[i][j] = matrix[j][i];
    }
  }
  return { matrix, gradient };
}

/**
 * 求解 (JᵀJ + λ·diag(JᵀJ))·Δ = -Jᵀr。
 *
 * 说明：未被任何约束涉及的变量在 JᵀJ 中整列为 0，
 * 直接加 λ·diag 会让矩阵保持奇异，这里对这些列改用绝对阻尼 1，
 * 使其增量恒为 0（初值保持不变），同时保证方程组可解。
 */
function solveDampedSystem(
  matrix: number[][],
  gradient: number[],
  lambda: number,
): number[] | null {
  const size = gradient.length;
  if (size === 0) {
    return [];
  }
  const damped = matrix.map((row, index) => {
    const copy = [...row];
    const diagonal = copy[index];
    const scale = diagonal > 1e-14 ? diagonal : 1;
    copy[index] = diagonal + lambda * scale;
    return copy;
  });
  return solveLinearSystem(
    damped,
    gradient.map((value) => -value),
  );
}

/** 带部分主元的高斯消元；矩阵奇异时返回 null。 */
function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const size = rhs.length;
  if (size === 0) {
    return [];
  }
  const augmented = matrix.map((row, index) => [...row, rhs[index]]);
  for (let column = 0; column < size; column++) {
    let pivotRow = column;
    let pivotValue = Math.abs(augmented[column][column]);
    for (let row = column + 1; row < size; row++) {
      const value = Math.abs(augmented[row][column]);
      if (value > pivotValue) {
        pivotValue = value;
        pivotRow = row;
      }
    }
    if (!Number.isFinite(pivotValue) || pivotValue < 1e-14) {
      return null;
    }
    if (pivotRow !== column) {
      const swap = augmented[pivotRow];
      augmented[pivotRow] = augmented[column];
      augmented[column] = swap;
    }
    const pivot = augmented[column][column];
    for (let row = column + 1; row < size; row++) {
      const factor = augmented[row][column] / pivot;
      if (factor === 0) {
        continue;
      }
      for (let index = column; index <= size; index++) {
        augmented[row][index] -= factor * augmented[column][index];
      }
    }
  }
  const solution = new Array<number>(size).fill(0);
  for (let row = size - 1; row >= 0; row--) {
    let sum = augmented[row][size];
    for (let column = row + 1; column < size; column++) {
      sum -= augmented[row][column] * solution[column];
    }
    const diagonal = augmented[row][row];
    if (!Number.isFinite(diagonal) || Math.abs(diagonal) < 1e-14) {
      return null;
    }
    solution[row] = sum / diagonal;
    if (!Number.isFinite(solution[row])) {
      return null;
    }
  }
  return solution;
}

/** 求值全部残差方程。 */
function evaluateResiduals(equations: ResidualEquation[], x: number[]): number[] {
  const residuals: number[] = [];
  for (const equation of equations) {
    residuals.push(equation(x));
  }
  return residuals;
}

/** 应用一次迭代步长，并钳制必须为正的变量。 */
function applyStep(x: number[], step: number[], positive: boolean[]): number[] {
  const next = x.map((value, index) => value + step[index]);
  clampPositives(next, positive);
  return next;
}

/** 把被固定点约束钉住的变量恢复成目标坐标。 */
function applyPins(values: number[], pins: Pin[]): void {
  for (const pin of pins) {
    values[pin.index] = pin.target;
  }
}

/** 残差平方和（LM 迭代的评价函数）。 */
function sumSquares(values: number[]): number {
  let total = 0;
  for (const value of values) {
    total += value * value;
  }
  return total;
}

/** 半径 / 宽高必须为正，非正值（含 NaN）一律钳制到下限。 */
function clampPositives(values: number[], positive: boolean[]): void {
  for (let index = 0; index < values.length; index++) {
    if (positive[index] && !(values[index] > MIN_POSITIVE_SIZE)) {
      values[index] = MIN_POSITIVE_SIZE;
    }
  }
}

/** 残差向量中的最大绝对值。 */
function maxAbs(values: number[]): number {
  let result = 0;
  for (const value of values) {
    const absolute = Math.abs(value);
    if (absolute > result) {
      result = absolute;
    }
  }
  return result;
}

/** 残差向量是否全部有限。 */
function isFiniteVector(values: number[]): boolean {
  for (const value of values) {
    if (!Number.isFinite(value)) {
      return false;
    }
  }
  return true;
}

/** 归一化容差。 */
function normalizeTolerance(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_TOLERANCE;
  }
  return value;
}

/** 归一化最大迭代次数。 */
function normalizeMaxIterations(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 1) {
    return DEFAULT_MAX_ITERATIONS;
  }
  return Math.floor(value);
}

/** 归一化阻尼初值。 */
function normalizeDamping(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_DAMPING;
  }
  return value;
}
