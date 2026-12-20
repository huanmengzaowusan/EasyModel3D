import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectService } from '../../src/modules/project/projectService';
import { useDocumentStore } from '../../src/stores/documentStore';
import { useProjectStore } from '../../src/stores/projectStore';
import { installFakeDesktopBridge, type FakeDesktopBridge } from '../helpers/fakeDesktopBridge';
import { createSampleFileText } from '../helpers/projectFixtures';

let bridge: FakeDesktopBridge;

function resetStores(): void {
  useDocumentStore.getState().resetDocument('DemoPart');
  useProjectStore.setState({
    recentProjects: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    recovery: null,
  });
}

describe('工程应用服务', () => {
  beforeEach(() => {
    resetStores();
  });

  afterEach(() => {
    bridge?.restore();
  });

  it('首次保存时走另存为并写入文件', async () => {
    bridge = installFakeDesktopBridge({
      saveDialogResult: { canceled: false, filePath: 'D:\\demo.em3d' },
    });

    const result = await projectService.save();

    expect(result.ok).toBe(true);
    expect(bridge.writes).toHaveLength(1);
    expect(bridge.writes[0].path).toBe('D:\\demo.em3d');
    expect(JSON.parse(bridge.writes[0].content).document.name).toBe('DemoPart');
    expect(useDocumentStore.getState().currentFilePath).toBe('D:\\demo.em3d');
    expect(useDocumentStore.getState().dirty).toBe(false);
  });

  it('保存失败时保留未保存标记并返回明确错误', async () => {
    bridge = installFakeDesktopBridge({
      saveDialogResult: { canceled: false, filePath: 'D:\\demo.em3d' },
      writeError: '没有写入权限：D:\\demo.em3d',
    });
    useDocumentStore.getState().markDirty();

    const result = await projectService.save();

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('没有写入权限');
    expect(useDocumentStore.getState().dirty).toBe(true);
    expect(useDocumentStore.getState().currentFilePath).toBeNull();
  });

  it('另存为使用对话框返回的路径并保留旧文件路径不变', async () => {
    bridge = installFakeDesktopBridge({
      saveDialogResult: { canceled: false, filePath: 'D:\\copy.em3d' },
    });
    useDocumentStore.getState().markSaved('D:\\demo.em3d');

    const result = await projectService.saveAs();

    expect(result.ok).toBe(true);
    expect(bridge.writes[0].path).toBe('D:\\copy.em3d');
    expect(useDocumentStore.getState().currentFilePath).toBe('D:\\copy.em3d');
  });

  it('取消保存对话框时给出取消提示且不写文件', async () => {
    bridge = installFakeDesktopBridge({
      saveDialogResult: { canceled: true, filePath: null },
    });

    const result = await projectService.saveAs();

    expect(result.ok).toBe(false);
    expect(result.message).toBe('已取消保存');
    expect(bridge.writes).toHaveLength(0);
  });

  it('打开工程后文档与文件路径同步更新', async () => {
    bridge = installFakeDesktopBridge({ readContent: createSampleFileText() });

    const result = await projectService.openPath('D:\\demo.em3d');

    expect(result.ok).toBe(true);
    expect(useDocumentStore.getState().document.name).toBe('DemoPart');
    expect(useDocumentStore.getState().document.objects).toHaveLength(1);
    expect(useDocumentStore.getState().currentFilePath).toBe('D:\\demo.em3d');
    expect(useDocumentStore.getState().dirty).toBe(false);
  });

  it('打开非法文件时保持当前文档不变', async () => {
    bridge = installFakeDesktopBridge({ readContent: '{ 损坏的 JSON' });
    useDocumentStore.getState().addObject({
      id: 'keep-1',
      name: '保留对象',
      kind: 'primitive',
      primitiveType: 'box',
      parameters: { width: 10, height: 10, depth: 10 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    });

    const result = await projectService.openPath('D:\\broken.em3d');

    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('不是合法的 JSON');
    expect(useDocumentStore.getState().document.objects).toHaveLength(1);
    expect(useDocumentStore.getState().document.objects[0].id).toBe('keep-1');
  });

  it('新建工程会清空文档与文件路径', async () => {
    bridge = installFakeDesktopBridge();
    useDocumentStore.getState().markSaved('D:\\demo.em3d');

    const result = projectService.newProject('新工程');

    expect(result.ok).toBe(true);
    expect(useDocumentStore.getState().document.name).toBe('新工程');
    expect(useDocumentStore.getState().document.objects).toHaveLength(0);
    expect(useDocumentStore.getState().currentFilePath).toBeNull();
    expect(useDocumentStore.getState().dirty).toBe(false);
  });

  it('自动保存写入独立的自动保存通道，不覆盖手动保存的文件', async () => {
    bridge = installFakeDesktopBridge();
    useDocumentStore.getState().markSaved('D:\\demo.em3d');
    useDocumentStore.getState().markDirty();

    const result = await projectService.autosave();

    expect(result.ok).toBe(true);
    expect(bridge.writes).toHaveLength(0);
    expect(bridge.autosaves).toHaveLength(1);
    expect(bridge.autosaves[0].meta.filePath).toBe('D:\\demo.em3d');
    expect(JSON.parse(bridge.autosaves[0].content).document.name).toBe('DemoPart');
  });

  it('没有未保存修改时不触发自动保存', async () => {
    bridge = installFakeDesktopBridge();

    const result = await projectService.autosave();

    expect(result.ok).toBe(true);
    expect(bridge.autosaves).toHaveLength(0);
  });

  it('保存成功后登记到最近工程列表', async () => {
    bridge = installFakeDesktopBridge({
      saveDialogResult: { canceled: false, filePath: 'D:\\demo.em3d' },
    });

    await projectService.save();

    expect(bridge.recent).toHaveLength(1);
    expect(bridge.recent[0].path).toBe('D:\\demo.em3d');
    expect(useProjectStore.getState().recentProjects).toHaveLength(1);
  });

  it('未保存更改确认：用户取消时中止', async () => {
    bridge = installFakeDesktopBridge({ unsavedDecision: 'cancel' });
    useDocumentStore.getState().markDirty();

    const outcome = await projectService.confirmUnsavedChanges();

    expect(outcome).toBe('cancel');
    expect(bridge.unsavedCalls).toBe(1);
  });

  it('未保存更改确认：用户选择保存时执行保存', async () => {
    bridge = installFakeDesktopBridge({
      unsavedDecision: 'save',
      saveDialogResult: { canceled: false, filePath: 'D:\\demo.em3d' },
    });
    useDocumentStore.getState().markDirty();

    const outcome = await projectService.confirmUnsavedChanges();

    expect(outcome).toBe('proceed');
    expect(bridge.writes).toHaveLength(1);
    expect(useDocumentStore.getState().dirty).toBe(false);
  });

  it('未保存更改确认：保存失败时中止，绝不丢弃数据', async () => {
    bridge = installFakeDesktopBridge({
      unsavedDecision: 'save',
      saveDialogResult: { canceled: false, filePath: 'D:\\demo.em3d' },
      writeError: '磁盘已满',
    });
    useDocumentStore.getState().markDirty();

    const outcome = await projectService.confirmUnsavedChanges();

    expect(outcome).toBe('cancel');
    expect(useDocumentStore.getState().dirty).toBe(true);
  });

  it('没有未保存修改时直接放行', async () => {
    bridge = installFakeDesktopBridge();

    const outcome = await projectService.confirmUnsavedChanges();

    expect(outcome).toBe('proceed');
    expect(bridge.unsavedCalls).toBe(0);
  });

  it('恢复自动保存内容后仍标记为未保存', async () => {
    bridge = installFakeDesktopBridge();

    const result = projectService.restoreRecovery({
      content: createSampleFileText(),
      meta: { projectId: 'project-test', projectName: 'DemoPart', filePath: null },
      savedAt: '2026-01-01T00:00:00.000Z',
    });

    expect(result.ok).toBe(true);
    expect(useDocumentStore.getState().document.objects).toHaveLength(1);
    expect(useDocumentStore.getState().dirty).toBe(true);
  });
});
