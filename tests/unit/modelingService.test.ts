import { beforeEach, describe, expect, it } from 'vitest';
import { modelingService } from '../../src/modules/modeling/modelingService';
import { useDocumentStore } from '../../src/stores/documentStore';

describe('建模应用服务', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
  });

  it('创建基础几何体后写入工程文档', () => {
    const result = modelingService.createPrimitive('box');

    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    const objects = useDocumentStore.getState().document.objects;
    expect(objects).toHaveLength(1);
    expect(objects[0].id).toBe(result.object?.id);
    expect(useDocumentStore.getState().dirty).toBe(true);
  });

  it('四种基础几何体都可以创建', () => {
    for (const type of ['box', 'sphere', 'cylinder', 'cone'] as const) {
      const result = modelingService.createPrimitive(type);
      expect(result.ok).toBe(true);
      expect(result.object?.primitiveType).toBe(type);
    }

    expect(useDocumentStore.getState().document.objects).toHaveLength(4);
  });

  it('创建后自动选中新对象', () => {
    const result = modelingService.createPrimitive('sphere');

    expect(result.ok).toBe(true);
    expect(useDocumentStore.getState().selectedObjectId).toBe(result.object?.id);
  });

  it('非法参数不会写入文档', () => {
    const result = modelingService.createPrimitive('box', { parameters: { width: -1 } });

    expect(result.ok).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(useDocumentStore.getState().document.objects).toHaveLength(0);
  });

  it('重复 ID 不会写入文档', () => {
    const first = modelingService.createPrimitive('box');
    expect(first.ok).toBe(true);

    const second = modelingService.createPrimitive('sphere', { id: first.object?.id });
    expect(second.ok).toBe(false);
    expect(second.errors[0]).toContain('重复');
    expect(useDocumentStore.getState().document.objects).toHaveLength(1);
  });

  it('可以切换对象显隐', () => {
    const result = modelingService.createPrimitive('box');
    const id = result.object?.id;
    expect(id).toBeTruthy();

    useDocumentStore.getState().toggleObjectVisibility(id!);
    expect(useDocumentStore.getState().document.objects[0].visible).toBe(false);

    useDocumentStore.getState().toggleObjectVisibility(id!);
    expect(useDocumentStore.getState().document.objects[0].visible).toBe(true);
  });
});
