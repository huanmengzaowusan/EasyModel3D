import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { PropertiesPanel } from '../../src/components/PropertiesPanel/PropertiesPanel';
import { historyService } from '../../src/modules/history/historyService';
import { useDocumentStore } from '../../src/stores/documentStore';
import type { ModelObject } from '../../src/core/types/document';

function createBox(): ModelObject {
  return {
    id: 'body-1',
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 100, height: 50, depth: 30 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

describe('属性面板的材料与工程属性', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
    historyService.clear();
    useDocumentStore.getState().addObject(createBox());
    useDocumentStore.getState().selectObject('body-1');
  });

  it('显示体积与表面积，并给出 mm³ / cm³ 换算', () => {
    render(<PropertiesPanel />);

    const volume = screen.getByTestId('properties-volume');
    expect(volume).toHaveTextContent('150000 mm³');
    expect(volume).toHaveTextContent('150 cm³');

    const area = screen.getByTestId('properties-surface-area');
    expect(area).toHaveTextContent('19000 mm²');
    expect(area).toHaveTextContent('190 cm²');
  });

  it('未指定材料时明确提示无法计算质量', () => {
    render(<PropertiesPanel />);

    expect(screen.getByTestId('properties-mass')).toHaveTextContent('未指定材料');
    expect(screen.getByTestId('properties-material-note')).toHaveTextContent('未指定材料');
  });

  it('选择材料后给出质量、密度与数据来源', async () => {
    const user = userEvent.setup();
    render(<PropertiesPanel />);

    await user.selectOptions(screen.getByTestId('properties-material-select'), 'steel-q235');

    expect(useDocumentStore.getState().document.objects[0].materialId).toBe('steel-q235');
    const mass = screen.getByTestId('properties-mass');
    expect(mass).toHaveTextContent('1.1775 kg');
    expect(mass).toHaveTextContent('1177.5 g');
    expect(screen.getByTestId('properties-density')).toHaveTextContent('7.85 g/cm³');
    expect(screen.getByTestId('properties-material-source')).toHaveTextContent('GB/T 700');
  });

  it('材料分配可以撤销', async () => {
    const user = userEvent.setup();
    render(<PropertiesPanel />);

    await user.selectOptions(screen.getByTestId('properties-material-select'), 'steel-q235');

    act(() => {
      historyService.undo();
    });

    expect(useDocumentStore.getState().document.objects[0].materialId).toBeNull();
    expect(screen.getByTestId('properties-mass')).toHaveTextContent('未指定材料');
  });

  it('明确区分解析计算与网格实测', () => {
    render(<PropertiesPanel />);

    const method = screen.getByTestId('properties-method');
    expect(method).toHaveTextContent('解析计算');
    expect(method).toHaveTextContent('网格实测');
    expect(method).toHaveTextContent('不是 B-rep 精确内核结果');
  });

  it('工程汇总显示总体积与总质量', async () => {
    const user = userEvent.setup();
    render(<PropertiesPanel />);

    expect(screen.getByTestId('properties-total-volume')).toHaveTextContent('150000 mm³');
    expect(screen.getByTestId('properties-total-mass')).toHaveTextContent('未指定材料');

    await user.selectOptions(screen.getByTestId('properties-material-select'), 'steel-q235');

    const panel = screen.getByTestId('properties-panel');
    expect(within(panel).getByTestId('properties-total-mass')).toHaveTextContent('1.1775 kg');
  });
});
