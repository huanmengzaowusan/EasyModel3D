import { beforeEach, describe, expect, it } from 'vitest';
import { useDocumentStore } from '../../src/stores/documentStore';
import { createSampleDocument } from '../helpers/projectFixtures';

describe('工程文档状态', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
  });

  it('载入文档会整体替换内容并清理选中状态', () => {
    useDocumentStore.getState().addObject({
      id: 'old-1',
      name: '旧对象',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 10, height: 10, depth: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    });
    useDocumentStore.getState().selectObject('old-1');

    useDocumentStore.getState().loadDocument(createSampleDocument(), 'D:\\demo.em3d');

    const state = useDocumentStore.getState();
    expect(state.document.objects).toHaveLength(1);
    expect(state.document.objects[0].id).toBe('body-1');
    expect(state.selectedObjectId).toBeNull();
    expect(state.currentFilePath).toBe('D:\\demo.em3d');
    expect(state.dirty).toBe(false);
  });

  it('标记已保存会记录路径并清除未保存标记', () => {
    useDocumentStore.getState().markDirty();
    expect(useDocumentStore.getState().dirty).toBe(true);

    useDocumentStore.getState().markSaved('D:\\demo.em3d');

    expect(useDocumentStore.getState().dirty).toBe(false);
    expect(useDocumentStore.getState().currentFilePath).toBe('D:\\demo.em3d');
  });

  it('重置文档会清空文件路径', () => {
    useDocumentStore.getState().markSaved('D:\\demo.em3d');
    useDocumentStore.getState().resetDocument('新工程');

    expect(useDocumentStore.getState().currentFilePath).toBeNull();
    expect(useDocumentStore.getState().dirty).toBe(false);
  });

  it('删除对象会同步清理选中状态', () => {
    useDocumentStore.getState().addObject({
      id: 'old-1',
      name: '旧对象',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 10, height: 10, depth: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    });
    useDocumentStore.getState().selectObject('old-1');

    expect(useDocumentStore.getState().removeObject('old-1')).toBe(true);
    expect(useDocumentStore.getState().selectedObjectId).toBeNull();
  });
});
