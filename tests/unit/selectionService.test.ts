import { beforeEach, describe, expect, it } from 'vitest';
import { selectionService } from '../../src/modules/selection/selectionService';
import { useDocumentStore } from '../../src/stores/documentStore';
import type { PrimitiveModelObject } from '../../src/core/types/document';

function createBox(id = 'body-1'): PrimitiveModelObject {
  return {
    id,
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: { position: [0, 25, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function addBox(id = 'body-1'): PrimitiveModelObject {
  const box = createBox(id);
  useDocumentStore.getState().addObject(box);
  return box;
}

describe('选择与编辑服务', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
  });

  it('选中存在的对象并同步到状态', () => {
    const box = addBox();

    const result = selectionService.select(box.id);

    expect(result.ok).toBe(true);
    expect(useDocumentStore.getState().selectedObjectId).toBe(box.id);
    expect(selectionService.getSelected()?.id).toBe(box.id);
  });

  it('选中不存在的对象时报错并清空选择', () => {
    addBox();
    selectionService.select('body-1');

    const result = selectionService.select('body-missing');

    expect(result.ok).toBe(false);
    expect(useDocumentStore.getState().selectedObjectId).toBeNull();
  });

  it('清除选择后不再有选中对象', () => {
    const box = addBox();
    selectionService.select(box.id);

    const result = selectionService.clear();

    expect(result.ok).toBe(true);
    expect(selectionService.getSelected()).toBeNull();
  });

  it('修改尺寸参数后文档同步更新', () => {
    const box = addBox();
    selectionService.select(box.id);

    const result = selectionService.updateParameters({ width: 120 });

    expect(result.ok).toBe(true);
    const target = useDocumentStore.getState().document.objects[0];
    expect(target.parameters).toEqual({ width: 120, height: 50, depth: 30 });
  });

  it('非法尺寸参数被拒绝且不写入文档', () => {
    const box = addBox();
    selectionService.select(box.id);

    const result = selectionService.updateParameters({ width: -1 });

    expect(result.ok).toBe(false);
    const target = useDocumentStore.getState().document.objects[0];
    expect(target.parameters).toEqual({ width: 100, height: 50, depth: 30 });
  });

  it('修改位置后文档同步更新', () => {
    const box = addBox();
    selectionService.select(box.id);

    const result = selectionService.updateTransform({ position: [10, 20, 30] });

    expect(result.ok).toBe(true);
    expect(useDocumentStore.getState().document.objects[0].transform.position).toEqual([
      10, 20, 30,
    ]);
  });

  it('缩放为 0 的变换被拒绝', () => {
    const box = addBox();
    selectionService.select(box.id);

    const result = selectionService.updateTransform({ scale: [0, 1, 1] });

    expect(result.ok).toBe(false);
    expect(useDocumentStore.getState().document.objects[0].transform.scale).toEqual([1, 1, 1]);
  });

  it('变换手柄产生的 0 缩放会被夹取到合法区间', () => {
    const box = addBox();
    selectionService.select(box.id);

    const result = selectionService.updateTransformFromTool({ scale: [0, 0, 0] });

    expect(result.ok).toBe(true);
    const scale = useDocumentStore.getState().document.objects[0].transform.scale;
    expect(scale.every((value) => Math.abs(value) >= 0.01)).toBe(true);
  });

  it('重命名生效，空名称被拒绝', () => {
    const box = addBox();
    selectionService.select(box.id);

    expect(selectionService.rename('  底板  ').ok).toBe(true);
    expect(useDocumentStore.getState().document.objects[0].name).toBe('底板');

    expect(selectionService.rename('   ').ok).toBe(false);
    expect(useDocumentStore.getState().document.objects[0].name).toBe('底板');
  });

  it('删除选中对象后文档与选择同时清理', () => {
    const box = addBox();
    selectionService.select(box.id);

    const result = selectionService.deleteSelected();

    expect(result.ok).toBe(true);
    expect(useDocumentStore.getState().document.objects).toHaveLength(0);
    expect(useDocumentStore.getState().selectedObjectId).toBeNull();
    expect(selectionService.getSelected()).toBeNull();
  });

  it('未选中对象时删除给出明确错误', () => {
    const result = selectionService.deleteSelected();

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('未选中');
  });
});
