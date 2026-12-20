import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/main/App';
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

describe('工程文件界面流程', () => {
  beforeEach(() => {
    resetStores();
  });

  afterEach(() => {
    bridge?.restore();
  });

  it('工具栏「保存」触发保存并写入工程文件', async () => {
    bridge = installFakeDesktopBridge({
      saveDialogResult: { canceled: false, filePath: 'D:\\demo.em3d' },
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /^保存$/ }));

    expect(bridge.writes).toHaveLength(1);
    expect(bridge.writes[0].path).toBe('D:\\demo.em3d');
    expect(useDocumentStore.getState().dirty).toBe(false);
    expect(screen.getByTestId('status-bar-file')).toHaveTextContent('demo.em3d');
  });

  it('状态栏在有未保存修改时给出标记', async () => {
    bridge = installFakeDesktopBridge();
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByTestId('status-bar-file')).toHaveTextContent('未保存');

    await user.click(screen.getByRole('button', { name: /^长方体$/ }));

    expect(screen.getByTestId('status-bar-file')).toHaveTextContent('*');
  });

  it('Ctrl+S 触发保存流程', async () => {
    bridge = installFakeDesktopBridge({
      saveDialogResult: { canceled: false, filePath: 'D:\\demo.em3d' },
    });
    render(<App />);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(bridge.writes).toHaveLength(1);
  });

  it('打开损坏文件时给出错误提示且文档保持不变', async () => {
    bridge = installFakeDesktopBridge({
      readContent: '{ 损坏的 JSON',
      openDialogResult: { canceled: false, filePath: 'D:\\demo.em3d' },
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /^长方体$/ }));
    const before = useDocumentStore.getState().document.objects.length;

    await user.click(screen.getByRole('button', { name: /^打开$/ }));

    await waitFor(() => {
      expect(screen.getByText(/不是合法的 JSON/)).toBeInTheDocument();
    });
    expect(useDocumentStore.getState().document.objects).toHaveLength(before);
    expect(useDocumentStore.getState().currentFilePath).toBeNull();
  });

  it('打开合法文件后模型树与状态栏同步更新', async () => {
    bridge = installFakeDesktopBridge({
      readContent: createSampleFileText(),
      openDialogResult: { canceled: false, filePath: 'D:\\demo.em3d' },
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /^打开$/ }));

    await waitFor(() => {
      expect(useDocumentStore.getState().document.objects).toHaveLength(1);
    });
    expect(screen.getByTestId('model-tree')).toHaveTextContent('Block');
    expect(screen.getByTestId('status-bar-file')).toHaveTextContent('demo.em3d');
  });
});
