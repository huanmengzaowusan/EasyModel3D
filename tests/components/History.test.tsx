import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/main/App';
import { historyService } from '../../src/modules/history/historyService';
import { useDocumentStore } from '../../src/stores/documentStore';

describe('撤销与重做交互', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
    historyService.clear();
  });

  it('没有任何历史时撤销与重做按钮都禁用', () => {
    render(<App />);

    expect(screen.getByTestId('toolbar-undo')).toBeDisabled();
    expect(screen.getByTestId('toolbar-redo')).toBeDisabled();
  });

  it('创建对象后撤销按钮可用，撤销后重做按钮可用', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /^长方体$/ }));

    expect(screen.getByTestId('toolbar-undo')).toBeEnabled();
    expect(screen.getByTestId('toolbar-redo')).toBeDisabled();

    await user.click(screen.getByTestId('toolbar-undo'));

    expect(useDocumentStore.getState().document.objects).toHaveLength(0);
    expect(screen.getByTestId('toolbar-undo')).toBeDisabled();
    expect(screen.getByTestId('toolbar-redo')).toBeEnabled();

    await user.click(screen.getByTestId('toolbar-redo'));

    expect(useDocumentStore.getState().document.objects).toHaveLength(1);
  });

  it('Ctrl+Z 与 Ctrl+Y 可以撤销与重做', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /^长方体$/ }));
    expect(useDocumentStore.getState().document.objects).toHaveLength(1);

    await user.keyboard('{Control>}z{/Control}');
    expect(useDocumentStore.getState().document.objects).toHaveLength(0);

    await user.keyboard('{Control>}y{/Control}');
    expect(useDocumentStore.getState().document.objects).toHaveLength(1);
  });

  it('撤销后状态栏给出明确提示', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: /^长方体$/ }));
    await user.click(screen.getByTestId('toolbar-undo'));

    expect(screen.getByText(/已撤销/)).toBeInTheDocument();
  });
});
