import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/main/App';
import { useUiStore } from '../../src/stores/uiStore';

describe('主界面骨架', () => {
  beforeEach(() => {
    useUiStore.getState().resetLayout();
  });

  it('完整显示菜单栏、工具栏、模型树、视口、属性面板与状态栏', () => {
    render(<App />);

    expect(screen.getByRole('menubar')).toBeInTheDocument();
    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    expect(screen.getByTestId('model-tree')).toBeInTheDocument();
    expect(screen.getByTestId('viewport')).toBeInTheDocument();
    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
    expect(screen.getByTestId('status-bar')).toBeInTheDocument();
  });

  it('通过视图菜单可以隐藏模型树与属性面板', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByText('视图'));
    await user.click(screen.getByText('显示/隐藏模型树'));
    expect(screen.queryByTestId('model-tree-panel')).not.toBeInTheDocument();

    await user.click(screen.getByText('视图'));
    await user.click(screen.getByText('显示/隐藏属性面板'));
    expect(screen.queryByTestId('properties-panel-region')).not.toBeInTheDocument();

    expect(screen.getByTestId('viewport-region')).toBeInTheDocument();
  });

  it('帮助菜单可以打开关于对话框并关闭', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByText('帮助'));
    await user.click(screen.getByText('关于 EasyModel 3D'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByText('关闭'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
