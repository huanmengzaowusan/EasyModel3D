import { describe, expect, it } from 'vitest';
import {
  PLACEMENT_GAP,
  computeCascadePosition,
  computePrimitiveExtents,
} from '../../src/core/modeling/primitiveExtents';
import type { ModelObject, PrimitiveModelObject } from '../../src/core/types/document';

function primitive(
  primitiveType: PrimitiveModelObject['primitiveType'],
  position: [number, number, number],
): PrimitiveModelObject {
  return {
    id: 'body-' + primitiveType + '-' + position[0],
    name: primitiveType,
    kind: 'primitive',
    primitiveType,
    parameters:
      primitiveType === 'box'
        ? { width: 100, height: 50, depth: 30 }
        : primitiveType === 'sphere'
          ? { radius: 30 }
          : { radius: 25, height: 60 },
    transform: { position, rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

describe('基础几何体名义尺寸', () => {
  it('按类型计算半尺寸', () => {
    expect(computePrimitiveExtents('box', { width: 100, height: 50, depth: 30 }).half).toEqual([
      50, 25, 15,
    ]);
    expect(computePrimitiveExtents('sphere', { radius: 30 }).half).toEqual([30, 30, 30]);
    expect(computePrimitiveExtents('cylinder', { radius: 25, height: 60 }).half).toEqual([
      25, 30, 25,
    ]);
    expect(computePrimitiveExtents('cone', { radius: 25, height: 60 }).half).toEqual([25, 30, 25]);
  });

  it('第一个对象落在原点附近，后续对象沿 X 轴依次排开', () => {
    const first = computeCascadePosition([], 'box', { width: 100, height: 50, depth: 30 });
    expect(first).toEqual([50 + PLACEMENT_GAP, 25, 0]);

    const second = computeCascadePosition([primitive('box', first)] as ModelObject[], 'box', {
      width: 100,
      height: 50,
      depth: 30,
    });
    expect(second[0]).toBeGreaterThan(first[0]);
  });

  it('隐藏对象不参与占位计算', () => {
    const hidden = primitive('box', [500, 25, 0]);
    hidden.visible = false;

    const position = computeCascadePosition([hidden] as ModelObject[], 'box', {
      width: 100,
      height: 50,
      depth: 30,
    });
    expect(position).toEqual([50 + PLACEMENT_GAP, 25, 0]);
  });
});
