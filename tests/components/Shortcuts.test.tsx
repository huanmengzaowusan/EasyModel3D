import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/main/App';
import { useUiStore } from '../../src/stores/uiStore';

describe('全局快捷键', () => {
  beforeEach(() => {
    useUiStore.getState().resetLayout();
    useUiStore.getState().closeDialog();
    useUiStore.getState().setStatusMessage('就绪');
  });

  it('触发没有可回退内容的命令时给出明确提示，而不是静默失败', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.keyboard('{Control>}z{/Control}');

    expect(screen.getByText(/没有可撤销的操作/)).toBeInTheDocument();
  });

  it('触发已实现的命令时直接执行', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.keyboard('{F1}');

    expect(screen.getByRole('dialog', { name: '键盘快捷键' })).toBeInTheDocument();
  });

  it('对话框打开时忽略全局快捷键', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.keyboard('{F1}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Control>}z{/Control}');
    expect(screen.queryByText(/没有可撤销的操作/)).not.toBeInTheDocument();
  });
});
