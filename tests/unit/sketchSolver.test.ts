import { describe, expect, it } from 'vitest';
import {
  createFixConstraint,
  evaluateConstraint,
  solveSketch,
  type SketchCircle,
  type SketchConstraint,
  type SketchData,
  type SketchEntity,
  type SketchLine,
  type SketchPoint,
  type SketchRectangle,
} from '../../src/core/sketch';

/** 构造一张草图（默认 XY 平面）。 */
function makeSketch(entities: SketchEntity[], constraints: SketchConstraint[]): SketchData {
  return { plane: 'xy', entities, constraints };
}

/** 取出第 index 个直线实体。 */
function lineOf(sketch: SketchData, index = 0): SketchLine {
  const entity = sketch.entities[index];
  if (!entity || entity.kind !== 'line') {
    throw new Error('期望直线实体');
  }
  return entity;
}

/** 取出第 index 个圆实体。 */
function circleOf(sketch: SketchData, index = 0): SketchCircle {
  const entity = sketch.entities[index];
  if (!entity || entity.kind !== 'circle') {
    throw new Error('期望圆实体');
  }
  return entity;
}

/** 取出第 index 个矩形实体。 */
function rectangleOf(sketch: SketchData, index = 0): SketchRectangle {
  const entity = sketch.entities[index];
  if (!entity || entity.kind !== 'rectangle') {
    throw new Error('期望矩形实体');
  }
  return entity;
}

/** 计算两条直线的归一化叉积（平行残差）。 */
function normalizedCross(first: SketchLine, second: SketchLine): number {
  const d1 = { x: first.end.x - first.start.x, y: first.end.y - first.start.y };
  const d2 = { x: second.end.x - second.start.x, y: second.end.y - second.start.y };
  const cross = d1.x * d2.y - d1.y * d2.x;
  const denominator = Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y);
  return Math.abs(cross / denominator);
}

/** 计算两条直线的无向夹角（度）。 */
function angleBetween(first: SketchLine, second: SketchLine): number {
  const d1 = { x: first.end.x - first.start.x, y: first.end.y - first.start.y };
  const d2 = { x: second.end.x - second.start.x, y: second.end.y - second.start.y };
  const cross = d1.x * d2.y - d1.y * d2.x;
  const dot = d1.x * d2.x + d1.y * d2.y;
  return (Math.atan2(Math.abs(cross), dot) * 180) / Math.PI;
}

describe('草图约束求解器', () => {
  it('已满足的约束保持几何不变', () => {
    const sketch = makeSketch(
      [{ id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } }],
      [{ id: 'constraint-1', kind: 'horizontal', entities: ['line-1'] }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    expect(result.maxResidual).toBeLessThan(1e-6);
    expect(result.unsatisfied).toEqual([]);
    expect(result.iterations).toBe(0);
    const line = lineOf(result.sketch);
    expect(line.start).toEqual({ x: 0, y: 0 });
    expect(line.end).toEqual({ x: 100, y: 0 });
  });

  it('垂直约束把直线拉正', () => {
    const sketch = makeSketch(
      [{ id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 37 } }],
      [{ id: 'constraint-1', kind: 'vertical', entities: ['line-1'] }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    const line = lineOf(result.sketch);
    expect(Math.abs(line.end.x - line.start.x)).toBeLessThan(1e-3);
  });

  it('距离约束把两点拉到指定距离', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
        { id: 'line-2', kind: 'line', start: { x: 30, y: 0 }, end: { x: 40, y: 0 } },
      ],
      [
        {
          id: 'constraint-1',
          kind: 'distance',
          entities: ['line-1', 'line-2'],
          points: ['line-1.start', 'line-2.end'],
          value: 50,
        },
      ],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    const first = lineOf(result.sketch, 0).start;
    const second = lineOf(result.sketch, 1).end;
    expect(Math.hypot(first.x - second.x, first.y - second.y)).toBeCloseTo(50, 3);
  });

  it('半径约束把圆改到目标半径', () => {
    const sketch = makeSketch(
      [{ id: 'circle-1', kind: 'circle', center: { x: 0, y: 0 }, radius: 30 }],
      [{ id: 'constraint-1', kind: 'radius', entities: ['circle-1'], value: 25 }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    expect(Math.abs(circleOf(result.sketch).radius - 25)).toBeLessThan(1e-3);
  });

  it('直径约束把圆改到目标直径', () => {
    const sketch = makeSketch(
      [{ id: 'circle-1', kind: 'circle', center: { x: 5, y: 5 }, radius: 30 }],
      [{ id: 'constraint-1', kind: 'diameter', entities: ['circle-1'], value: 50 }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    expect(Math.abs(circleOf(result.sketch).radius - 25)).toBeLessThan(1e-3);
  });

  it('相等约束让两个圆半径一致', () => {
    const sketch = makeSketch(
      [
        { id: 'circle-1', kind: 'circle', center: { x: 0, y: 0 }, radius: 30 },
        { id: 'circle-2', kind: 'circle', center: { x: 80, y: 0 }, radius: 12 },
      ],
      [{ id: 'constraint-1', kind: 'equal', entities: ['circle-1', 'circle-2'] }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    const first = circleOf(result.sketch, 0);
    const second = circleOf(result.sketch, 1);
    expect(Math.abs(first.radius - second.radius)).toBeLessThan(1e-3);
  });

  it('重合约束把两个端点拉到同一点', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 37 } },
        { id: 'line-2', kind: 'line', start: { x: 20, y: 5 }, end: { x: 60, y: 60 } },
      ],
      [
        {
          id: 'constraint-1',
          kind: 'coincident',
          entities: ['line-1', 'line-2'],
          points: ['line-1.end', 'line-2.start'],
        },
      ],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    const first = lineOf(result.sketch, 0).end;
    const second = lineOf(result.sketch, 1).start;
    expect(Math.abs(first.x - second.x)).toBeLessThan(1e-3);
    expect(Math.abs(first.y - second.y)).toBeLessThan(1e-3);
  });

  it('平行约束把两条直线拉平行', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } },
        { id: 'line-2', kind: 'line', start: { x: 0, y: 10 }, end: { x: 100, y: 47 } },
      ],
      [{ id: 'constraint-1', kind: 'parallel', entities: ['line-1', 'line-2'] }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    expect(normalizedCross(lineOf(result.sketch, 0), lineOf(result.sketch, 1))).toBeLessThan(1e-3);
  });

  it('垂直相交约束把两条直线拉成直角', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } },
        { id: 'line-2', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 47 } },
      ],
      [{ id: 'constraint-1', kind: 'perpendicular', entities: ['line-1', 'line-2'] }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    const first = lineOf(result.sketch, 0);
    const second = lineOf(result.sketch, 1);
    expect(angleBetween(first, second)).toBeCloseTo(90, 3);
  });

  it('角度约束把两条直线拉到指定夹角', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } },
        { id: 'line-2', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 40 } },
      ],
      [{ id: 'constraint-1', kind: 'angle', entities: ['line-1', 'line-2'], value: 30 }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    expect(angleBetween(lineOf(result.sketch, 0), lineOf(result.sketch, 1))).toBeCloseTo(30, 3);
  });

  it('固定点约束让该点保持不动', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 10, y: 20 }, end: { x: 60, y: 20 } },
        { id: 'line-2', kind: 'line', start: { x: 0, y: 0 }, end: { x: 35, y: 0 } },
      ],
      [
        createFixConstraint('line-1', 'start', { x: 10, y: 20 }),
        {
          id: 'constraint-2',
          kind: 'distance',
          entities: ['line-1', 'line-2'],
          points: ['line-1.start', 'line-2.end'],
          value: 50,
        },
      ],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    const start = lineOf(result.sketch, 0).start;
    expect(Math.abs(start.x - 10)).toBeLessThan(1e-3);
    expect(Math.abs(start.y - 20)).toBeLessThan(1e-3);
    // 目标坐标要随草图副本一起输出，便于界面持久化。
    const fixed = result.sketch.constraints[0] as SketchConstraint & {
      fixedPoint?: SketchPoint;
    };
    expect(fixed.fixedPoint).toEqual({ x: 10, y: 20 });
  });

  it('点在线上约束把点拉到圆周上', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
        { id: 'circle-1', kind: 'circle', center: { x: 0, y: 0 }, radius: 20 },
      ],
      [
        {
          id: 'constraint-1',
          kind: 'pointOnEntity',
          entities: ['circle-1'],
          points: ['line-1.end'],
        },
      ],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    const end = lineOf(result.sketch, 0).end;
    const circle = circleOf(result.sketch, 1);
    expect(Math.hypot(end.x - circle.center.x, end.y - circle.center.y)).toBeCloseTo(
      circle.radius,
      3,
    );
  });

  it('求解不会修改输入草图', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 37 } },
        { id: 'circle-1', kind: 'circle', center: { x: 10, y: 10 }, radius: 30 },
      ],
      [
        { id: 'constraint-1', kind: 'vertical', entities: ['line-1'] },
        { id: 'constraint-2', kind: 'radius', entities: ['circle-1'], value: 25 },
      ],
    );
    const before = JSON.parse(JSON.stringify(sketch)) as SketchData;

    const result = solveSketch(sketch);

    expect(sketch).toEqual(before);
    expect(result.sketch).not.toBe(sketch);
    expect(result.sketch.entities[0]).not.toBe(sketch.entities[0]);
  });

  it('非法约束不抛异常并给出说明', () => {
    const sketch = makeSketch(
      [{ id: 'circle-1', kind: 'circle', center: { x: 0, y: 0 }, radius: 10 }],
      [
        { id: 'constraint-1', kind: 'radius', entities: ['circle-1'] },
        { id: 'constraint-2', kind: 'horizontal', entities: ['line-404'] },
      ],
    );

    expect(() => solveSketch(sketch)).not.toThrow();
    const result = solveSketch(sketch);

    expect(result.converged).toBe(false);
    expect(result.unsatisfied.some((text) => text.includes('constraint-1'))).toBe(true);
    expect(result.unsatisfied.some((text) => text.includes('constraint-2'))).toBe(true);
    expect(result.unsatisfied.some((text) => text.includes('缺少参数'))).toBe(true);
    expect(result.unsatisfied.every((text) => text.startsWith('无效约束'))).toBe(true);
  });

  it('矩形求解后宽高保持为正且为有限数', () => {
    const sketch = makeSketch(
      [
        { id: 'rect-1', kind: 'rectangle', corner: { x: 0, y: 0 }, width: 100, height: 50 },
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 50 } },
      ],
      [
        {
          id: 'constraint-1',
          kind: 'distance',
          entities: ['rect-1', 'line-1'],
          points: ['rect-1.corner', 'line-1.end'],
          value: 120,
        },
      ],
    );

    const result = solveSketch(sketch);

    const rectangle = rectangleOf(result.sketch);
    expect(Number.isFinite(rectangle.width)).toBe(true);
    expect(Number.isFinite(rectangle.height)).toBe(true);
    expect(rectangle.width).toBeGreaterThan(0);
    expect(rectangle.height).toBeGreaterThan(0);
    const end = lineOf(result.sketch, 1).end;
    expect(Math.hypot(rectangle.corner.x - end.x, rectangle.corner.y - end.y)).toBeCloseTo(120, 3);
  });

  it('半径目标非法时钳制为正并如实报告残差', () => {
    const sketch = makeSketch(
      [{ id: 'circle-1', kind: 'circle', center: { x: 0, y: 0 }, radius: 10 }],
      [{ id: 'constraint-1', kind: 'radius', entities: ['circle-1'], value: -5 }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(false);
    expect(circleOf(result.sketch).radius).toBeGreaterThan(0);
    expect(result.unsatisfied.some((text) => text.includes('半径约束'))).toBe(true);
  });

  it('参考尺寸不参与求解但会给出提示', () => {
    const sketch = makeSketch(
      [{ id: 'circle-1', kind: 'circle', center: { x: 0, y: 0 }, radius: 30 }],
      [{ id: 'constraint-1', kind: 'radius', entities: ['circle-1'], value: 25, reference: true }],
    );

    const result = solveSketch(sketch);

    expect(circleOf(result.sketch).radius).toBe(30);
    expect(result.unsatisfied.some((text) => text.includes('参考尺寸，未参与求解'))).toBe(true);
  });

  it('已禁用的约束既不参与求解也不算未满足', () => {
    const sketch = makeSketch(
      [{ id: 'circle-1', kind: 'circle', center: { x: 0, y: 0 }, radius: 30 }],
      [{ id: 'constraint-1', kind: 'radius', entities: ['circle-1'], value: 25, disabled: true }],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(true);
    expect(result.unsatisfied).toEqual([]);
    expect(circleOf(result.sketch).radius).toBe(30);
  });

  it('未满足约束的说明带有中文名称与残差数值', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
        { id: 'line-2', kind: 'line', start: { x: 30, y: 0 }, end: { x: 40, y: 0 } },
      ],
      [
        {
          id: 'constraint-1',
          kind: 'distance',
          entities: ['line-1', 'line-2'],
          points: ['line-1.start', 'line-2.end'],
          value: 50,
          reference: true,
        },
      ],
    );

    const result = solveSketch(sketch);

    expect(result.unsatisfied.length).toBe(1);
    expect(result.unsatisfied[0]).toMatch(
      /^距离约束（line-1\.start↔line-2\.end）残差 \d+\.\d{2} mm/,
    );
  });

  it('无法同时满足的约束会按中文名称逐条报告残差', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 10, y: 0 } },
        { id: 'line-2', kind: 'line', start: { x: 100, y: 0 }, end: { x: 120, y: 0 } },
      ],
      [
        createFixConstraint('line-1', 'start', { x: 0, y: 0 }),
        createFixConstraint('line-2', 'start', { x: 100, y: 0 }),
        {
          id: 'constraint-3',
          kind: 'distance',
          entities: ['line-1', 'line-2'],
          points: ['line-1.start', 'line-2.start'],
          value: 50,
        },
      ],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(false);
    expect(result.unsatisfied.length).toBe(1);
    expect(result.unsatisfied[0]).toMatch(
      /^距离约束（line-1\.start↔line-2\.start）残差 \d+\.\d{2} mm$/,
    );
  });

  it('角度约束的残差按度报告', () => {
    const sketch = makeSketch(
      [
        { id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } },
        { id: 'line-2', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 40 } },
      ],
      [
        { id: 'constraint-1', kind: 'angle', entities: ['line-1', 'line-2'], value: 30 },
        { id: 'constraint-2', kind: 'angle', entities: ['line-1', 'line-2'], value: 60 },
      ],
    );

    const result = solveSketch(sketch);

    expect(result.converged).toBe(false);
    expect(result.unsatisfied.length).toBe(2);
    expect(result.unsatisfied[0]).toMatch(/^角度约束（line-1↔line-2）残差 \d+\.\d{2} °$/);
    expect(result.unsatisfied[1]).toMatch(/^角度约束（line-1↔line-2）残差 \d+\.\d{2} °$/);
  });
});

describe('草图约束残差评估', () => {
  it('未满足的约束返回非零残差', () => {
    const sketch = makeSketch(
      [{ id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 37 } }],
      [],
    );

    const residual = evaluateConstraint(sketch, {
      id: 'constraint-1',
      kind: 'horizontal',
      entities: ['line-1'],
    });

    expect(residual).not.toBeNull();
    expect(residual).toBeCloseTo(37, 6);
  });

  it('已满足的约束返回接近 0 的残差', () => {
    const sketch = makeSketch(
      [{ id: 'line-1', kind: 'line', start: { x: 0, y: 0 }, end: { x: 100, y: 0 } }],
      [],
    );

    const residual = evaluateConstraint(sketch, {
      id: 'constraint-1',
      kind: 'horizontal',
      entities: ['line-1'],
    });

    expect(residual).toBeCloseTo(0, 9);
  });

  it('无法评估的约束返回 null', () => {
    const sketch = makeSketch(
      [{ id: 'circle-1', kind: 'circle', center: { x: 0, y: 0 }, radius: 10 }],
      [],
    );

    expect(
      evaluateConstraint(sketch, { id: 'constraint-1', kind: 'radius', entities: ['circle-1'] }),
    ).toBeNull();
    expect(
      evaluateConstraint(sketch, {
        id: 'constraint-2',
        kind: 'horizontal',
        entities: ['line-404'],
      }),
    ).toBeNull();
  });
});
