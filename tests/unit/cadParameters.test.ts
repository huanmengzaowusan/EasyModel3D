import { describe, expect, it } from 'vitest';
import {
  FEATURE_PARAMETER_SPECS,
  listFeatureParameters,
  validateFeatureParameters,
} from '../../src/core/cad/parameters';
import { updateObjectParametersCommand } from '../../src/core/modeling/updateParametersCommand';
import type { FeatureModelObject } from '../../src/core/types/document';

function feature(type: 'extrude' | 'revolve'): FeatureModelObject {
  return {
    id: 'feature-1',
    name: '拉伸体',
    kind: 'feature',
    feature: { type, sketchId: 'sketch-1' },
    parameters: type === 'extrude' ? { distance: 20 } : { angle: 360 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

describe('特征参数规格', () => {
  it('拉伸与旋转各有唯一的可编辑参数', () => {
    expect(FEATURE_PARAMETER_SPECS.extrude.map((spec) => spec.key)).toEqual(['distance']);
    expect(FEATURE_PARAMETER_SPECS.revolve.map((spec) => spec.key)).toEqual(['angle']);
  });

  it('按规格顺序取出参数条目并带上单位', () => {
    const entries = listFeatureParameters('extrude', { distance: 35 });
    expect(entries).toHaveLength(1);
    expect(entries[0].value).toBe(35);
    expect(entries[0].unit).toBe('mm');
  });

  it('非法取值被拒绝并给出原因', () => {
    const zero = validateFeatureParameters('extrude', { distance: 0 });
    expect(zero.ok).toBe(false);
    if (!zero.ok) {
      expect(zero.errors[0]).toContain('拉伸距离');
    }

    const tooLarge = validateFeatureParameters('revolve', { angle: 720 });
    expect(tooLarge.ok).toBe(false);

    const valid = validateFeatureParameters('revolve', { angle: 180 });
    expect(valid.ok).toBe(true);
  });
});

describe('对象参数更新命令', () => {
  it('特征参数可以更新并保持其余参数', () => {
    const target = feature('extrude');
    const result = updateObjectParametersCommand(target, { distance: 42 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect((result.object.parameters as Record<string, number>)['distance']).toBe(42);
    }
  });

  it('非法特征参数不会写入', () => {
    const target = feature('extrude');
    const result = updateObjectParametersCommand(target, { distance: -5 });
    expect(result.ok).toBe(false);
  });

  it('草图与实体没有可编辑参数', () => {
    const sketchObject = {
      id: 'sketch-1',
      name: '草图',
      kind: 'sketch' as const,
      sketch: { plane: 'xy' as const, entities: [], constraints: [] },
      parameters: {},
      transform: {
        position: [0, 0, 0] as [number, number, number],
        rotation: [0, 0, 0] as [number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      },
      materialId: null,
      visible: true,
    };
    const result = updateObjectParametersCommand(sketchObject, { distance: 10 });
    expect(result.ok).toBe(false);
  });
});
