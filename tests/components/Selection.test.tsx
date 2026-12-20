import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/main/App';
import { isPrimitiveObject } from '../../src/core/types/document';
import { useDocumentStore } from '../../src/stores/documentStore';

function toolbarButton(name: RegExp): HTMLElement {
  return screen.getByRole('button', { name });
}

describe('选择、变换与属性编辑流程', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
  });

  it('模型树选中对象后属性面板显示可编辑参数', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^长方体$/));
    const tree = screen.getByTestId('model-tree');
    await user.click(within(tree).getByText('长方体 1'));

    const properties = screen.getByTestId('properties-panel');
    expect(within(properties).getByTestId('properties-name-input')).toHaveValue('长方体 1');
    expect(within(properties).getByTestId('properties-parameter-width')).toHaveValue(100);
    const object = useDocumentStore.getState().document.objects[0];
    expect(within(properties).getByTestId('properties-position-x')).toHaveValue(
      object.transform.position[0],
    );
    expect(within(properties).getByTestId('properties-delete')).toBeInTheDocument();
  });

  it('在属性面板修改尺寸后工程文档同步更新', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^长方体$/));
    const properties = screen.getByTestId('properties-panel');
    const width = within(properties).getByTestId('properties-parameter-width');

    await user.clear(width);
    await user.type(width, '120');
    await user.tab();

    const target = useDocumentStore.getState().document.objects[0];
    expect(target.parameters).toEqual({ width: 120, height: 50, depth: 30 });
  });

  it('在属性面板修改位置后工程文档同步更新', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^长方体$/));
    const properties = screen.getByTestId('properties-panel');
    const positionX = within(properties).getByTestId('properties-position-x');

    await user.clear(positionX);
    await user.type(positionX, '35');
    await user.tab();

    expect(useDocumentStore.getState().document.objects[0].transform.position).toEqual([35, 25, 0]);
  });

  it('非法尺寸被拒绝并给出错误提示', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^长方体$/));
    const properties = screen.getByTestId('properties-panel');
    const width = within(properties).getByTestId('properties-parameter-width');

    await user.clear(width);
    await user.type(width, '-10');
    await user.tab();

    const target = useDocumentStore.getState().document.objects[0];
    expect(isPrimitiveObject(target) ? target.parameters : null).toEqual({
      width: 100,
      height: 50,
      depth: 30,
    });
    expect(screen.getByTestId('status-bar')).toHaveTextContent('宽度');
  });

  it('删除对象后模型树、视口数据与属性面板同时清理', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^长方体$/));
    await user.click(
      within(screen.getByTestId('properties-panel')).getByTestId('properties-delete'),
    );

    expect(useDocumentStore.getState().document.objects).toHaveLength(0);
    expect(useDocumentStore.getState().selectedObjectId).toBeNull();
    expect(screen.getByTestId('model-tree')).toHaveTextContent('0 个对象');
    expect(screen.getByTestId('properties-panel')).toHaveTextContent('未选中对象');
  });

  it('Delete 快捷键删除选中的对象', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^长方体$/));
    await user.click(within(screen.getByTestId('model-tree')).getByText('长方体 1'));
    expect(useDocumentStore.getState().selectedObjectId).not.toBeNull();

    await user.keyboard('{Delete}');

    expect(useDocumentStore.getState().document.objects).toHaveLength(0);
    expect(useDocumentStore.getState().selectedObjectId).toBeNull();
  });

  it('复制命令生成参数一致的新对象并自动选中', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^长方体$/));
    await user.click(within(screen.getByTestId('model-tree')).getByText('长方体 1'));
    await user.click(toolbarButton(/^复制$/));

    const objects = useDocumentStore.getState().document.objects;
    expect(objects).toHaveLength(2);
    expect(objects[0].parameters).toEqual(objects[1].parameters);
    expect(objects[0].id).not.toBe(objects[1].id);
    expect(objects[1].transform.position[0]).toBeGreaterThan(objects[0].transform.position[0]);
    expect(useDocumentStore.getState().selectedObjectId).toBe(objects[1].id);
  });
});
