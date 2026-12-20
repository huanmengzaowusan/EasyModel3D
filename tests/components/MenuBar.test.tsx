import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MenuBar } from '../../src/components/MenuBar/MenuBar';

describe('菜单栏', () => {
  it('渲染全部一级菜单', () => {
    render(<MenuBar onCommand={vi.fn()} />);

    for (const label of ['文件', '编辑', '视图', '建模', '分析', '帮助']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('未实现的命令被显式禁用并标注', async () => {
    const user = userEvent.setup();
    const onCommand = vi.fn();
    render(<MenuBar onCommand={onCommand} />);

    await user.click(screen.getByText('文件'));

    const plannedItem = screen.getByText('新建工程').closest('button');
    expect(plannedItem).not.toBeNull();
    expect(plannedItem).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('未实现').length).toBeGreaterThan(0);

    await user.click(plannedItem as HTMLElement);
    expect(onCommand).not.toHaveBeenCalled();
  });

  it('已实现的命令会被触发', async () => {
    const user = userEvent.setup();
    const onCommand = vi.fn();
    render(<MenuBar onCommand={onCommand} />);

    await user.click(screen.getByText('视图'));
    await user.click(screen.getByText('重置布局'));

    expect(onCommand).toHaveBeenCalledWith('view.resetLayout');
  });
});
