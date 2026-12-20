import { describe, expect, it } from 'vitest';
import {
  MODEL_TREE_GROUPS,
  SCHEMA_VERSION,
  createEmptyProject,
  createId,
  groupObjectsByKind,
  type ModelObject,
} from '../../src/core/types/document';

function createObject(kind: ModelObject['kind'], name: string): ModelObject {
  return {
    id: createId('body'),
    name,
    kind,
    parameters: {},
    transform: {
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    },
    materialId: null,
    visible: true,
  };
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
});
