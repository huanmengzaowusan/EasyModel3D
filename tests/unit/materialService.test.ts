import { beforeEach, describe, expect, it } from 'vitest';
import { materialService } from '../../src/modules/materials/materialService';
import { historyService } from '../../src/modules/history/historyService';
import { useDocumentStore } from '../../src/stores/documentStore';
import type { ModelObject } from '../../src/core/types/document';

function createBox(materialId: string | null = null): ModelObject {
  return {
    id: 'body-1',
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId,
    visible: true,
  };
}

describe('材料应用服务', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
    historyService.clear();
    useDocumentStore.getState().addObject(createBox());
  });

  it('内置材料库没有错误且能列出材料', () => {
    expect(materialService.libraryErrors()).toHaveLength(0);

    const materials = materialService.list();
    expect(materials.length).toBeGreaterThan(5);
    expect(materials.some((material) => material.id === 'steel-q235')).toBe(true);
  });

  it('分配材料后写入文档并给出提示', () => {
    const result = materialService.assign('body-1', 'steel-q235');

    expect(result.ok).toBe(true);
    expect(result.message).toContain('长方体 1');
    expect(useDocumentStore.getState().document.objects[0].materialId).toBe('steel-q235');
  });

  it('材料分配可以撤销与重做', () => {
    materialService.assign('body-1', 'steel-q235');

    historyService.undo();
    expect(useDocumentStore.getState().document.objects[0].materialId).toBeNull();

    historyService.redo();
    expect(useDocumentStore.getState().document.objects[0].materialId).toBe('steel-q235');
  });

  it('分配不存在的材料时报错且不写入文档', () => {
    const result = materialService.assign('body-1', 'not-a-material');

    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('材料不存在');
    expect(useDocumentStore.getState().document.objects[0].materialId).toBeNull();
  });

  it('对象不存在时给出明确错误', () => {
    const result = materialService.assign('body-missing', 'steel-q235');

    expect(result.ok).toBe(false);
    expect(result.errors.join('；')).toContain('对象不存在');
  });

  it('清除材料后质量计算不再有材料依据', () => {
    materialService.assign('body-1', 'steel-q235');
    const result = materialService.assign('body-1', null);

    expect(result.ok).toBe(true);
    expect(useDocumentStore.getState().document.objects[0].materialId).toBeNull();
    expect(materialService.get('body-1')).toBeNull();
  });

  it('按 ID 取得的材料包含密度与来源', () => {
    const material = materialService.get('steel-q235');

    expect(material?.properties.density).toBe(7.85);
    expect(material?.source).toContain('GB/T 700');
  });
});
