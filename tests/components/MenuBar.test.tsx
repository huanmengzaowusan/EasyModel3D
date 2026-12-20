import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MenuBar } from '../../src/components/MenuBar/MenuBar';

describe('菜单栏', () => {
  it('渲染全部一级菜单', () => {
    render(<MenuBar onCommand={vi.fn()} onOpenRecent={vi.fn()} />);

    for (const label of ['文件', '编辑', '视图', '建模', '分析', '帮助']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it('未实现的命令被显式禁用并标注', async () => {
    const user = userEvent.setup();
    const onCommand = vi.fn();
    render(<MenuBar onCommand={onCommand} onOpenRecent={vi.fn()} />);

    await user.click(screen.getByText('编辑'));

    const plannedItem = screen.getByText('撤销').closest('button');
    expect(plannedItem).not.toBeNull();
    expect(plannedItem).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getAllByText('未实现').length).toBeGreaterThan(0);

    await user.click(plannedItem as HTMLElement);
    expect(onCommand).not.toHaveBeenCalled();
  });

  it('已实现的命令会被触发', async () => {
    const user = userEvent.setup();
    const onCommand = vi.fn();
    render(<MenuBar onCommand={onCommand} onOpenRecent={vi.fn()} />);

    await user.click(screen.getByText('视图'));
    await user.click(screen.getByText('重置布局'));

    expect(onCommand).toHaveBeenCalledWith('view.resetLayout');
  });

  it('阶段 5 的工程文件命令已启用', async () => {
    const user = userEvent.setup();
    const onCommand = vi.fn();
    render(<MenuBar onCommand={onCommand} onOpenRecent={vi.fn()} />);

    await user.click(screen.getByText('文件'));

    for (const label of ['新建工程', '打开工程', '保存工程', '另存为']) {
      const item = screen.getByText(label).closest('button');
      expect(item).not.toBeNull();
      expect(item).toHaveAttribute('aria-disabled', 'false');
    }

    await user.click(screen.getByText('保存工程'));
    expect(onCommand).toHaveBeenCalledWith('file.save');
  });

  it('最近工程为空时给出明确占位', async () => {
    const user = userEvent.setup();
    render(<MenuBar onCommand={vi.fn()} onOpenRecent={vi.fn()} />);

    await user.click(screen.getByText('文件'));

    expect(screen.getByTestId('menu-recent-empty')).toHaveTextContent('（暂无记录）');
  });
});
