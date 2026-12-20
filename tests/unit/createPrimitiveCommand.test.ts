import { describe, expect, it } from 'vitest';
import {
  buildPrimitiveName,
  createPrimitiveCommand,
} from '../../src/core/modeling/createPrimitiveCommand';
import type { ModelObject } from '../../src/core/types/document';

describe('基础几何体创建命令', () => {
  it('创建成功的对象具备完整参数与默认变换', () => {
    const result = createPrimitiveCommand({ type: 'box' }, { existingObjects: [] });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const object = result.object;
    expect(object.kind).toBe('primitive');
    expect(object.primitiveType).toBe('box');
    expect(object.parameters).toEqual({ width: 100, height: 50, depth: 30 });
    expect(object.transform.rotation).toEqual([0, 0, 0]);
    expect(object.transform.scale).toEqual([1, 1, 1]);
    expect(object.visible).toBe(true);
    expect(object.materialId).toBeNull();
    expect(object.id.length).toBeGreaterThan(0);
  });

  it('每次创建都得到唯一 ID', () => {
    const existing: ModelObject[] = [];
    const ids = new Set<string>();

    for (let index = 0; index < 20; index += 1) {
      const result = createPrimitiveCommand({ type: 'sphere' }, { existingObjects: existing });
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      ids.add(result.object.id);
      existing.push(result.object);
    }

    expect(ids.size).toBe(20);
  });

  it('显式 ID 与已有对象重复时创建失败', () => {
    const first = createPrimitiveCommand(
      { type: 'box', id: 'body-fixed' },
      { existingObjects: [] },
    );
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }

    const second = createPrimitiveCommand(
      { type: 'sphere', id: 'body-fixed' },
      { existingObjects: [first.object] },
    );

    expect(second.ok).toBe(false);
    if (second.ok) {
      return;
    }
    expect(second.errors[0]).toContain('body-fixed');
  });

  it('非法参数创建失败且不会产出对象', () => {
    const result = createPrimitiveCommand(
      { type: 'box', parameters: { width: -10 } },
      { existingObjects: [] },
    );

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('同类型对象按数量自动编号命名', () => {
    expect(buildPrimitiveName('box', [])).toBe('长方体 1');

    const first = createPrimitiveCommand({ type: 'box' }, { existingObjects: [] });
    expect(first.ok).toBe(true);
    if (!first.ok) {
      return;
    }

    const second = createPrimitiveCommand({ type: 'box' }, { existingObjects: [first.object] });
    expect(second.ok).toBe(true);
    if (!second.ok) {
      return;
    }
    expect(second.object.name).toBe('长方体 2');
  });

  it('显式指定位置时按输入摆放', () => {
    const result = createPrimitiveCommand(
      { type: 'cone', position: [1, 2, 3] },
      { existingObjects: [] },
    );

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.object.transform.position).toEqual([1, 2, 3]);
  });
});
