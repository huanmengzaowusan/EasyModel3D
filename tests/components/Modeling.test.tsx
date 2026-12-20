import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../../src/main/App';
import { isPrimitiveObject, type ModelObject } from '../../src/core/types/document';
import { useDocumentStore } from '../../src/stores/documentStore';

/** 取出对象的基础几何体类型，便于断言创建结果。 */
function primitiveTypes(objects: ModelObject[]): string[] {
  return objects.map((object) => (isPrimitiveObject(object) ? object.primitiveType : object.kind));
}

function toolbarButton(name: RegExp): HTMLElement {
  return screen.getByRole('button', { name });
}

describe('基础几何体创建流程', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
  });

  it('从工具栏创建长方体后，文档、模型树与属性面板同步更新', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^长方体$/));

    const objects = useDocumentStore.getState().document.objects;
    expect(objects).toHaveLength(1);
    expect(objects[0].kind).toBe('primitive');
    expect(primitiveTypes(objects)).toEqual(['box']);

    const tree = screen.getByTestId('model-tree');
    expect(within(tree).getByText('长方体 1')).toBeInTheDocument();
    expect(within(tree).getByText('1 个对象')).toBeInTheDocument();

    const properties = screen.getByTestId('properties-panel');
    expect(within(properties).getByTestId('properties-name-input')).toHaveValue('长方体 1');
    expect(within(properties).getByTestId('properties-object-type')).toHaveTextContent('长方体');
    const parameters = within(properties).getByTestId('properties-parameters');
    expect(parameters).toHaveTextContent('宽度');
    expect(parameters).toHaveTextContent('mm');
    expect(within(parameters).getByTestId('properties-parameter-width')).toHaveValue(100);
  });

  it('四种基础几何体都能创建且编号递增', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^长方体$/));
    await user.click(toolbarButton(/^球体$/));
    await user.click(toolbarButton(/^圆柱体$/));
    await user.click(toolbarButton(/^圆锥体$/));

    const objects = useDocumentStore.getState().document.objects;
    expect(primitiveTypes(objects)).toEqual(['box', 'sphere', 'cylinder', 'cone']);
    expect(objects.map((object) => object.name)).toEqual([
      '长方体 1',
      '球体 1',
      '圆柱体 1',
      '圆锥体 1',
    ]);
    expect(new Set(objects.map((object) => object.id)).size).toBe(4);
  });

  it('模型树可以切换对象显隐', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(toolbarButton(/^球体$/));
    const object = useDocumentStore.getState().document.objects[0];

    const toggle = screen.getByTestId('model-tree-visibility-' + object.id);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');

    await user.click(toggle);

    expect(useDocumentStore.getState().document.objects[0].visible).toBe(false);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });
});
