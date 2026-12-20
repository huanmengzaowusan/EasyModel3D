import { describe, expect, it } from 'vitest';
import {
  buildMaterialSnapshots,
  findBuiltInMaterial,
  getBuiltInMaterialLibrary,
  listBuiltInMaterials,
  resolveMaterial,
  validateMaterial,
  validateMaterialLibrary,
} from '../../src/core/materials';
import type { ModelObject } from '../../src/core/types/document';

function createObject(id: string, materialId: string | null): ModelObject {
  return {
    id,
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId,
    visible: true,
  };
}

describe('材料校验', () => {
  it('内置材料库通过校验', () => {
    const result = validateMaterialLibrary(getBuiltInMaterialLibrary().library);

    expect(result.errors).toHaveLength(0);
    expect(result.ok).toBe(true);
  });

  it('内置材料库没有校验错误且包含 Q235', () => {
    expect(getBuiltInMaterialLibrary().errors).toHaveLength(0);

    const q235 = findBuiltInMaterial('steel-q235');
    expect(q235).not.toBeNull();
    expect(q235?.grade).toBe('Q235');
    expect(q235?.properties.density).toBe(7.85);
  });

  it('每种材料都带单位、数据来源与适用范围，且 ID 唯一', () => {
    const materials = listBuiltInMaterials();

    expect(materials.length).toBeGreaterThan(5);
    const ids = new Set<string>();
    for (const material of materials) {
      expect(material.source.trim().length).toBeGreaterThan(0);
      expect(material.scope.trim().length).toBeGreaterThan(0);
      expect(material.properties.density).toBeGreaterThan(0);
      expect(ids.has(material.id)).toBe(false);
      ids.add(material.id);
    }
  });

  it('不同牌号不共用同一套密度参数', () => {
    const steel = findBuiltInMaterial('steel-q235');
    const aluminium = findBuiltInMaterial('al-6061t6');

    expect(steel?.properties.density).not.toBe(aluminium?.properties.density);
  });

  it('缺少数据来源的材料被拒绝', () => {
    const result = validateMaterial({
      id: 'x',
      name: '测试材料',
      grade: 'X',
      category: 'metal',
      properties: { density: 7.85 },
      scope: '仅用于测试',
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('source');
  });

  it('缺少适用范围的材料被拒绝', () => {
    const result = validateMaterial({
      id: 'x',
      name: '测试材料',
      grade: 'X',
      category: 'metal',
      properties: { density: 7.85 },
      source: '测试来源',
    });

    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('scope');
  });

  it('密度为零或超出合理范围时报错', () => {
    const zero = validateMaterial({
      id: 'x',
      name: '测试材料',
      grade: 'X',
      category: 'metal',
      properties: { density: 0 },
      source: '测试来源',
      scope: '仅用于测试',
    });
    const huge = validateMaterial({
      id: 'x',
      name: '测试材料',
      grade: 'X',
      category: 'metal',
      properties: { density: 7800 },
      source: '测试来源',
      scope: '仅用于测试',
    });

    expect(zero.ok).toBe(false);
    expect(huge.ok).toBe(false);
    expect(huge.errors.join('；')).toContain('g/cm³');
  });

  it('材料库中 ID 重复时报错', () => {
    const entry = {
      id: 'dup',
      name: '测试材料',
      grade: 'X',
      category: 'metal',
      properties: { density: 7.85 },
      source: '测试来源',
      scope: '仅用于测试',
    };
    const result = validateMaterialLibrary({ schemaVersion: '1.0', materials: [entry, entry] });

    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('重复');
  });
});

describe('材料解析与快照', () => {
  it('快照优先于内置材料库', () => {
    const snapshot = {
      id: 'steel-q235',
      name: '自定义碳钢',
      grade: 'Q235-自定义',
      category: 'metal' as const,
      properties: { density: 7.8 },
      source: '自定义来源',
      scope: '仅用于测试',
    };

    expect(resolveMaterial('steel-q235', [snapshot])?.properties.density).toBe(7.8);
    expect(resolveMaterial('steel-q235')?.properties.density).toBe(7.85);
    expect(resolveMaterial(null)).toBeNull();
    expect(resolveMaterial('不存在的材料')).toBeNull();
  });

  it('工程快照只收录实际引用的材料', () => {
    const objects = [
      createObject('a', 'steel-q235'),
      createObject('b', 'steel-q235'),
      createObject('c', null),
    ];

    const snapshots = buildMaterialSnapshots(objects);

    expect(snapshots).toHaveLength(1);
    expect(snapshots[0].id).toBe('steel-q235');
    expect(snapshots[0].properties.density).toBe(7.85);
  });
});
