import { describe, expect, it } from 'vitest';
import {
  buildSketchViewBox,
  clientToSketchPoint,
  computeSketchBounds,
  createConstraintDraft,
  listSketchPoints,
} from '../../src/core/sketch/view';
import type { SketchData } from '../../src/core/sketch/types';

/** 构造一张直线草图（两个端点）。 */
function lineSketch(): SketchData {
  return {
    plane: 'xy',
    entities: [
      {
        id: 'line-1',
        kind: 'line',
        start: { x: 0, y: 0 },
        end: { x: 10, y: 0 },
      },
    ],
    constraints: [],
  };
}

describe('草图显示辅助', () => {
  it('空草图给出默认包围盒', () => {
    const bounds = computeSketchBounds({ plane: 'xy', entities: [], constraints: [] });
    expect(bounds.minX).toBe(-10);
    expect(bounds.maxX).toBe(10);
  });

  it('包围盒覆盖直线、圆与矩形的全部范围', () => {
    const bounds = computeSketchBounds({
      plane: 'xy',
      entities: [
        { id: 'l1', kind: 'line', start: { x: -5, y: 2 }, end: { x: 8, y: 3 } },
        { id: 'c1', kind: 'circle', center: { x: 10, y: 10 }, radius: 4 },
        { id: 'r1', kind: 'rectangle', corner: { x: 0, y: 0 }, width: 20, height: 12 },
      ],
      constraints: [],
    });
    expect(bounds.minX).toBe(-5);
    expect(bounds.maxX).toBe(20);
    expect(bounds.minY).toBe(0);
    expect(bounds.maxY).toBe(14);
  });

  it('视图盒翻转 Y 轴，保持草图坐标向上', () => {
    const viewBox = buildSketchViewBox({ minX: 0, minY: 0, maxX: 10, maxY: 20 }, 0);
    expect(viewBox.x).toBe(0);
    expect(viewBox.y).toBe(-20);
    expect(viewBox.width).toBe(10);
    expect(viewBox.height).toBe(20);
  });

  it('屏幕坐标转换为草图坐标时 Y 轴翻转', () => {
    const viewBox = buildSketchViewBox({ minX: 0, minY: 0, maxX: 100, maxY: 100 }, 0);
    const point = clientToSketchPoint(
      50,
      50,
      { left: 0, top: 0, width: 100, height: 100 },
      viewBox,
    );
    expect(point.x).toBeCloseTo(50, 6);
    expect(point.y).toBeCloseTo(50, 6);

    const top = clientToSketchPoint(
      50,
      0,
      { left: 0, top: 0, width: 100, height: 100 },
      viewBox,
    );
    expect(top.y).toBeCloseTo(100, 6);
  });

  it('列出可参与约束的点：直线端点、圆心、矩形角点', () => {
    const handles = listSketchPoints({
      plane: 'xy',
      entities: [
        { id: 'l1', kind: 'line', start: { x: 1, y: 2 }, end: { x: 3, y: 4 } },
        { id: 'c1', kind: 'circle', center: { x: 5, y: 6 }, radius: 2 },
        { id: 'r1', kind: 'rectangle', corner: { x: 7, y: 8 }, width: 2, height: 3 },
      ],
      constraints: [],
    });

    expect(handles.map((handle) => handle.ref)).toEqual([
      'l1.start',
      'l1.end',
      'c1.center',
      'r1.corner',
    ]);
  });
});

describe('草图约束草稿', () => {
  it('重合约束需要两个点', () => {
    const sketch = lineSketch();
    const missing = createConstraintDraft(sketch, 'coincident', [], ['line-1.start']);
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error).toContain('两个点');
    }

    const created = createConstraintDraft(
      sketch,
      'coincident',
      [],
      ['line-1.start', 'line-1.end'],
    );
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.constraint.points).toEqual(['line-1.start', 'line-1.end']);
    }
  });

  it('距离约束需要数值', () => {
    const sketch = lineSketch();
    const missing = createConstraintDraft(sketch, 'distance', [], ['line-1.start', 'line-1.end']);
    expect(missing.ok).toBe(false);

    const created = createConstraintDraft(
      sketch,
      'distance',
      [],
      ['line-1.start', 'line-1.end'],
      25,
    );
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.constraint.value).toBe(25);
    }
  });

  it('半径约束需要一个圆', () => {
    const sketch: SketchData = {
      plane: 'xy',
      entities: [{ id: 'c1', kind: 'circle', center: { x: 0, y: 0 }, radius: 5 }],
      constraints: [],
    };
    const rejected = createConstraintDraft(sketch, 'radius', [], [], 8);
    expect(rejected.ok).toBe(false);

    const created = createConstraintDraft(sketch, 'radius', ['c1'], [], 8);
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.constraint.entities).toEqual(['c1']);
      expect(created.constraint.value).toBe(8);
    }
  });

  it('水平约束需要一条直线', () => {
    const sketch = lineSketch();
    const created = createConstraintDraft(sketch, 'horizontal', ['line-1'], []);
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.constraint.entities).toEqual(['line-1']);
    }

    const rejected = createConstraintDraft(sketch, 'horizontal', [], []);
    expect(rejected.ok).toBe(false);
  });

  it('固定约束记录当前坐标作为目标值', () => {
    const sketch = lineSketch();
    const created = createConstraintDraft(sketch, 'fix', [], ['line-1.start']);
    expect(created.ok).toBe(true);
    if (created.ok) {
      const fixed = created.constraint as { fixedPoint?: { x: number; y: number } };
      expect(fixed.fixedPoint).toEqual({ x: 0, y: 0 });
    }
  });
});
