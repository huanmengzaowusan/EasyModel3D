import { describe, expect, it } from 'vitest';
import {
  MODEL_TREE_GROUPS,
  SCHEMA_VERSION,
  createEmptyProject,
  createId,
  createTransform,
  groupObjectsByKind,
  isPrimitiveObject,
  type ModelObject,
  type Vec3,
} from '../../src/core/types/document';
import { createEmptySketch } from '../../src/core/sketch/types';
import { createSampleMeshData } from '../helpers/projectFixtures';

function createObject(kind: ModelObject['kind'], name: string): ModelObject {
  const base = {
    id: createId('body'),
    name,
    transform: createTransform(),
    materialId: null,
    visible: true,
  };
  if (kind === 'primitive') {
    return {
      ...base,
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 100, height: 50, depth: 30 },
    };
  }
  if (kind === 'sketch') {
    return { ...base, kind: 'sketch', sketch: createEmptySketch(), parameters: {} };
  }
  if (kind === 'feature') {
    return {
      ...base,
      kind: 'feature',
      feature: { type: 'extrude', sketchId: 'sketch-1' },
      parameters: { distance: 20 },
    };
  }
  if (kind === 'solid') {
    return {
      ...base,
      kind: 'solid',
      solid: {
        type: 'boolean',
        operation: 'union',
        firstObjectId: 'body-1',
        secondObjectId: 'body-2',
      },
      parameters: {},
    };
  }
  return { ...base, kind: 'mesh', mesh: createSampleMeshData(), parameters: {} };
}

describe('工程文档模型', () => {
  it('新建工程得到空文档并带结构版本号', () => {
    const document = createEmptyProject('DemoPart');

    expect(document.name).toBe('DemoPart');
    expect(document.objects).toHaveLength(0);
    expect(document.schemaVersion).toBe(SCHEMA_VERSION);
    expect(document.lengthUnit).toBe('mm');
    expect(document.massUnit).toBe('kg');
  });

  it('生成的 ID 唯一且带前缀', () => {
    const ids = new Set(Array.from({ length: 50 }, () => createId('body')));

    expect(ids.size).toBe(50);
    expect([...ids].every((id) => id.startsWith('body-'))).toBe(true);
  });

  it('默认变换为单位阵', () => {
    const transform = createTransform();

    expect(transform.position).toEqual([0, 0, 0]);
    expect(transform.rotation).toEqual([0, 0, 0]);
    expect(transform.scale).toEqual([1, 1, 1]);
  });

  it('可区分基础几何体与通用对象', () => {
    expect(isPrimitiveObject(createObject('primitive', '长方体'))).toBe(true);
    expect(isPrimitiveObject(createObject('mesh', '网格'))).toBe(false);
  });

  it('对象按模型树分组归类', () => {
    const objects = [
      createObject('primitive', '长方体'),
      createObject('solid', '实体'),
      createObject('sketch', '草图'),
    ];
    const grouped = groupObjectsByKind(objects);

    expect(grouped.get('solids')).toHaveLength(2);
    expect(grouped.get('sketches')).toHaveLength(1);
    expect(grouped.get('features')).toHaveLength(0);
    expect(MODEL_TREE_GROUPS).toHaveLength(4);
  });

  it('变换位置使用工程长度单位', () => {
    const position: Vec3 = [1, 2, 3];
    expect(createTransform(position).position).toEqual([1, 2, 3]);
  });
});
