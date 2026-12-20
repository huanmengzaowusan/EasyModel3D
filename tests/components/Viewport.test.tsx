import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Viewport } from '../../src/components/Viewport/Viewport';
import { useUiStore } from '../../src/stores/uiStore';
import { createFakeRenderer } from '../helpers/fakeRenderer';

describe('三维视口组件', () => {
  it('把渲染画布挂载到视口容器', () => {
    const renderer = createFakeRenderer();
    render(<Viewport createRenderer={() => renderer} />);

    const stage = screen.getByTestId('viewport-stage');
    expect(stage).toBeInTheDocument();
    expect(stage.contains(renderer.domElement)).toBe(true);
    expect(screen.getByTestId('viewport-engine-badge')).toHaveTextContent('Three.js 场景');
  });

  it('重置视角与适配模型会给出明确状态反馈', async () => {
    const user = userEvent.setup();
    render(<Viewport createRenderer={() => createFakeRenderer()} />);

    await user.click(screen.getByTestId('viewport-reset-view'));
    expect(useUiStore.getState().statusMessage).toBe('视角已重置');

    await user.click(screen.getByTestId('viewport-fit-model'));
    expect(useUiStore.getState().statusMessage).toBe('视图已适配模型');
  });

  it('网格与坐标轴按钮反映当前显隐状态', async () => {
    const user = userEvent.setup();
    render(<Viewport createRenderer={() => createFakeRenderer()} />);

    const gridButton = screen.getByTestId('viewport-toggle-grid');
    const axesButton = screen.getByTestId('viewport-toggle-axes');
    expect(gridButton).toHaveAttribute('aria-pressed', 'true');
    expect(axesButton).toHaveAttribute('aria-pressed', 'true');

    await user.click(gridButton);
    expect(gridButton).toHaveAttribute('aria-pressed', 'false');
    expect(useUiStore.getState().statusMessage).toBe('已隐藏网格辅助线');

    await user.click(axesButton);
    expect(axesButton).toHaveAttribute('aria-pressed', 'false');
    expect(useUiStore.getState().statusMessage).toBe('已隐藏坐标轴');
  });

  it('卸载时释放渲染器并移除画布', () => {
    const renderer = createFakeRenderer();
    const { unmount } = render(<Viewport createRenderer={() => renderer} />);

    unmount();

    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.domElement.isConnected).toBe(false);
  });

  it('渲染器不可用时显示明确错误提示', () => {
    render(
      <Viewport
        createRenderer={() => {
          throw new Error('WebGL 不可用');
        }}
      />,
    );

    const error = screen.getByTestId('viewport-error');
    expect(error).toBeInTheDocument();
    expect(error).toHaveTextContent('WebGL 不可用');
  });
});
