import { describe, expect, it } from 'vitest';
import { computeObjectSignature, listDependents } from '../../src/core/cad/signature';
import type {
  FeatureModelObject,
  ModelObject,
  PrimitiveModelObject,
  SketchModelObject,
  SolidModelObject,
} from '../../src/core/types/document';

function box(id: string, width = 100): PrimitiveModelObject {
  return {
    id,
    name: id,
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width, height: 50, depth: 30 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function sketch(id: string, width = 10): SketchModelObject {
  return {
    id,
    name: id,
    kind: 'sketch',
    sketch: {
      plane: 'xy',
      entities: [
        { id: 'r1', kind: 'rectangle', corner: { x: 0, y: 0 }, width, height: 20 },
      ],
      constraints: [],
    },
    parameters: {},
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function feature(id: string, sketchId: string, distance = 5): FeatureModelObject {
  return {
    id,
    name: id,
    kind: 'feature',
    feature: { type: 'extrude', sketchId },
    parameters: { distance },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function solid(id: string, firstObjectId: string, secondObjectId: string): SolidModelObject {
  return {
    id,
    name: id,
    kind: 'solid',
    solid: { type: 'boolean', operation: 'union', firstObjectId, secondObjectId },
    parameters: {},
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

describe('对象求值签名', () => {
  it('自身参数变化时签名改变', () => {
    const before = computeObjectSignature(box('body-1', 100), [box('body-1', 100)]);
    const after = computeObjectSignature(box('body-1', 200), [box('body-1', 200)]);
    expect(before).not.toBe(after);
  });

  it('特征签名跟随依赖草图变化', () => {
    const sketchA = sketch('sketch-1', 10);
    const sketchB = sketch('sketch-1', 20);
    const featureObject = feature('feature-1', 'sketch-1');

    const before = computeObjectSignature(featureObject, [sketchA, featureObject]);
    const after = computeObjectSignature(featureObject, [sketchB, featureObject]);
    expect(before).not.toBe(after);
  });

  it('特征参数变化时签名改变', () => {
    const objects: ModelObject[] = [sketch('sketch-1'), feature('feature-1', 'sketch-1', 5)];
    const before = computeObjectSignature(objects[1], objects);
    const changed = [objects[0], feature('feature-1', 'sketch-1', 8)];
    const after = computeObjectSignature(changed[1], changed);
    expect(before).not.toBe(after);
  });

  it('布尔实体签名跟随两个来源对象变化', () => {
    const first = box('body-1', 100);
    const second = box('body-2', 100);
    const result = solid('solid-1', 'body-1', 'body-2');

    const before = computeObjectSignature(result, [first, second, result]);
    const changedFirst = box('body-1', 200);
    const after = computeObjectSignature(result, [changedFirst, second, result]);
    expect(before).not.toBe(after);
  });

  it('循环依赖不会无限递归', () => {
    const a = solid('solid-a', 'solid-b', 'solid-b');
    const b = solid('solid-b', 'solid-a', 'solid-a');
    const signature = computeObjectSignature(a, [a, b]);
    expect(signature).toContain('cycle:');
  });
});

describe('依赖对象列表', () => {
  it('列出依赖草图的特征与依赖来源的实体', () => {
    const objects: ModelObject[] = [
      sketch('sketch-1'),
      feature('feature-1', 'sketch-1'),
      box('body-1'),
      box('body-2'),
      solid('solid-1', 'body-1', 'body-2'),
    ];

    expect(listDependents('sketch-1', objects)).toEqual(['feature-1']);
    expect(listDependents('body-1', objects)).toEqual(['solid-1']);
    expect(listDependents('body-2', objects)).toEqual(['solid-1']);
    expect(listDependents('feature-1', objects)).toEqual([]);
  });
});
