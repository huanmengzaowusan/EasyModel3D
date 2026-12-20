import { describe, expect, it } from 'vitest';
import { updatePrimitiveParametersCommand } from '../../src/core/modeling/updateParametersCommand';
import type { PrimitiveModelObject } from '../../src/core/types/document';

function box(): PrimitiveModelObject {
  return {
    id: 'body-1',
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

describe('基础几何体参数更新命令', () => {
  it('只覆盖传入的参数，其余参数保持原值', () => {
    const result = updatePrimitiveParametersCommand(box(), { height: 60 });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.object.parameters).toEqual({ width: 100, height: 60, depth: 30 });
  });

  it('更新结果不影响原对象（不可变更新）', () => {
    const source = box();
    const result = updatePrimitiveParametersCommand(source, { width: 200 });

    expect(result.ok).toBe(true);
    expect(source.parameters).toEqual({ width: 100, height: 50, depth: 30 });
  });

  it('越界参数被拒绝并给出明确错误', () => {
    const result = updatePrimitiveParametersCommand(box(), { width: -5 });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.errors[0]).toContain('宽度');
  });

  it('非有限数值被拒绝', () => {
    const result = updatePrimitiveParametersCommand(box(), { depth: Number.NaN });

    expect(result.ok).toBe(false);
  });

  it('不支持的对象类型给出明确错误', () => {
    const meshObject = {
      id: 'mesh-1',
      name: '网格',
      kind: 'mesh' as const,
      parameters: {},
      transform: {
        position: [0, 0, 0] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      },
      materialId: null,
      visible: true,
    };

    const result = updatePrimitiveParametersCommand(meshObject, { width: 10 });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.errors[0]).toContain('暂不支持');
  });
});
