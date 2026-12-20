import { beforeEach, describe, expect, it } from 'vitest';
import { historyService } from '../../src/modules/history/historyService';
import { modelingService } from '../../src/modules/modeling/modelingService';
import { projectService } from '../../src/modules/project/projectService';
import { selectionService } from '../../src/modules/selection/selectionService';
import { useDocumentStore } from '../../src/stores/documentStore';
import { useHistoryStore } from '../../src/stores/historyStore';
import { createSampleFileText } from '../helpers/projectFixtures';

function objects() {
  return useDocumentStore.getState().document.objects;
}

describe('历史应用服务', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
    historyService.clear();
  });

  it('创建对象后可以撤销，重做后对象恢复', () => {
    const created = modelingService.createPrimitive('box');
    expect(created.ok).toBe(true);
    expect(objects()).toHaveLength(1);

    const undone = historyService.undo();
    expect(undone.ok).toBe(true);
    expect(objects()).toHaveLength(0);
    expect(useDocumentStore.getState().selectedObjectId).toBeNull();

    const redone = historyService.redo();
    expect(redone.ok).toBe(true);
    expect(objects()).toHaveLength(1);
    expect(objects()[0].id).toBe(created.object?.id);
  });

  it('删除对象后撤销可以按原顺序恢复对象', () => {
    const first = modelingService.createPrimitive('box');
    const second = modelingService.createPrimitive('sphere');
    const third = modelingService.createPrimitive('cylinder');
    const selectedId = second.object?.id ?? '';

    selectionService.select(selectedId);
    const deleted = selectionService.deleteSelected();
    expect(deleted.ok).toBe(true);
    expect(objects()).toHaveLength(2);

    historyService.undo();

    expect(objects()).toHaveLength(3);
    expect(objects().map((item) => item.id)).toEqual([
      first.object?.id,
      selectedId,
      third.object?.id,
    ]);
  });

  it('修改参数后撤销可以恢复旧参数', () => {
    modelingService.createPrimitive('box');
    const id = objects()[0].id;
    selectionService.select(id);

    selectionService.updateParameters({ width: 120 });
    expect(objects()[0].parameters).toEqual({ width: 120, height: 50, depth: 30 });

    historyService.undo();

    expect(objects()[0].parameters).toEqual({ width: 100, height: 50, depth: 30 });
  });

  it('修改变换后撤销可以恢复旧位姿', () => {
    modelingService.createPrimitive('box');
    const id = objects()[0].id;
    selectionService.select(id);
    const original = [...objects()[0].transform.position];

    selectionService.updateTransform({ position: [10, 20, 30] });
    expect(objects()[0].transform.position).toEqual([10, 20, 30]);

    historyService.undo();

    expect(objects()[0].transform.position).toEqual(original);
  });

  it('重命名与显隐切换同样可以撤销', () => {
    modelingService.createPrimitive('box');
    const id = objects()[0].id;
    selectionService.select(id);

    selectionService.rename('底板');
    selectionService.setVisibility(id, false);
    expect(objects()[0].name).toBe('底板');
    expect(objects()[0].visible).toBe(false);

    historyService.undo();
    expect(objects()[0].visible).toBe(true);
    expect(objects()[0].name).toBe('底板');

    historyService.undo();
    expect(objects()[0].name).toBe('长方体 1');
  });

  it('多次撤销与重做不会造成状态不一致', () => {
    modelingService.createPrimitive('box');
    const id = objects()[0].id;
    selectionService.select(id);
    selectionService.updateParameters({ width: 120 });
    selectionService.updateTransform({ position: [5, 0, 0] });
    selectionService.updateParameters({ height: 80 });

    const snapshot = () => JSON.stringify(objects());

    const afterOperations = snapshot();
    historyService.undo();
    historyService.undo();
    historyService.undo();
    historyService.undo();

    expect(objects()).toHaveLength(0);
    expect(useDocumentStore.getState().selectedObjectId).toBeNull();

    historyService.redo();
    historyService.redo();
    historyService.redo();
    historyService.redo();

    expect(snapshot()).toBe(afterOperations);
  });

  it('撤销后执行新操作会清空重做栈', () => {
    modelingService.createPrimitive('box');
    historyService.undo();
    expect(historyService.canRedo()).toBe(true);

    modelingService.createPrimitive('sphere');

    expect(historyService.canRedo()).toBe(false);
  });

  it('一次拖拽中的连续变换合并为一步', () => {
    modelingService.createPrimitive('box');
    const id = objects()[0].id;
    selectionService.select(id);

    const original = [...objects()[0].transform.position];
    selectionService.beginTransformSession(id);
    selectionService.updateTransformFromTool({ position: [10, 0, 0] }, id);
    selectionService.updateTransformFromTool({ position: [20, 0, 0] }, id);
    selectionService.updateTransformFromTool({ position: [30, 0, 0] }, id);
    selectionService.endTransformSession();

    // 创建 1 步 + 拖拽合并后的 1 步。
    expect(useHistoryStore.getState().undoDepth).toBe(2);
    expect(objects()[0].transform.position).toEqual([30, 0, 0]);

    historyService.undo();

    expect(objects()[0].transform.position).toEqual(original);
  });

  it('属性面板的每次修改都是独立的一步', () => {
    modelingService.createPrimitive('box');
    const id = objects()[0].id;
    selectionService.select(id);

    selectionService.updateParameters({ width: 120 });
    selectionService.updateParameters({ width: 140 });

    // 创建 1 步 + 两次参数修改共 3 步。
    expect(useHistoryStore.getState().undoDepth).toBe(3);

    historyService.undo();
    expect(objects()[0].parameters).toEqual({ width: 120, height: 50, depth: 30 });

    historyService.undo();
    expect(objects()[0].parameters).toEqual({ width: 100, height: 50, depth: 30 });
  });

  it('两次独立拖拽不会被误合并', () => {
    modelingService.createPrimitive('box');
    const id = objects()[0].id;
    selectionService.select(id);

    selectionService.beginTransformSession(id);
    selectionService.updateTransformFromTool({ position: [10, 0, 0] }, id);
    selectionService.endTransformSession();

    selectionService.beginTransformSession(id);
    selectionService.updateTransformFromTool({ position: [20, 0, 0] }, id);
    selectionService.endTransformSession();

    // 创建 1 步 + 两次拖拽共 3 步。
    expect(useHistoryStore.getState().undoDepth).toBe(3);

    historyService.undo();
    expect(objects()[0].transform.position).toEqual([10, 0, 0]);
  });

  it('新建工程会清空历史', () => {
    modelingService.createPrimitive('box');
    expect(historyService.canUndo()).toBe(true);

    projectService.newProject('新工程');

    expect(historyService.canUndo()).toBe(false);
    expect(historyService.canRedo()).toBe(false);
    expect(useHistoryStore.getState().undoDepth).toBe(0);
  });

  it('打开工程会清空历史', () => {
    modelingService.createPrimitive('box');
    expect(historyService.canUndo()).toBe(true);

    const result = projectService.loadContent(createSampleFileText(), 'D:\\demo.em3d');

    expect(result.ok).toBe(true);
    expect(historyService.canUndo()).toBe(false);
    expect(objects()).toHaveLength(1);
  });

  it('没有可撤销的操作时给出明确错误', () => {
    const result = historyService.undo();

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('没有可撤销');
  });
});
