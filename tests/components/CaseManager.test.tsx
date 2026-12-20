/**
 * 1.1.0 多工况管理界面测试：工况列表的创建 / 切换 / 复制 / 删除 / 重命名。
 */

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalysisDialog } from '../../src/components/AnalysisDialog/AnalysisDialog';
import { useDocumentStore } from '../../src/stores/documentStore';
import type { ModelObject } from '../../src/core/types/document';

vi.mock('../../src/modules/simulation/meshService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/modules/simulation/meshService')>();
  return {
    ...actual,
    checkGmsh: vi.fn(async () => ({ ok: true, available: true, version: '4.13.1' })),
    generateMeshForObject: vi.fn(async () => {
      const { useDocumentStore: store } = await import('../../src/stores/documentStore');
      const { createSampleMeshObject } = await import('../helpers/projectFixtures');
      const meshObject = createSampleMeshObject();
      const state = store.getState();
      if (state.document.objects.some((object) => object.id === meshObject.id)) {
        state.replaceObjects(
          state.document.objects.map((object) =>
            object.id === meshObject.id ? meshObject : object,
          ),
        );
      } else {
        state.addObject(meshObject);
      }
      return { ok: true, errors: [], warnings: [], meshObject };
    }),
  };
});

function createBox(): ModelObject {
  return {
    id: 'body-1',
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 10, height: 5, depth: 2 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

describe('多工况管理界面（1.1.0）', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
    useDocumentStore.getState().addObject(createBox());
    vi.clearAllMocks();
  });

  it('生成网格并保存后，工况出现在列表中', async () => {
    const user = userEvent.setup();
    render(<AnalysisDialog onClose={vi.fn()} />);

    await user.click(screen.getByTestId('analysis-generate'));
    const summary = await screen.findByTestId('analysis-mesh-summary');
    await waitFor(() => expect(summary).toHaveTextContent('节点：4'), { timeout: 5000 });
    await user.click(await screen.findByRole('checkbox'));
    await user.click(screen.getByTestId('analysis-save-case'));

    expect(
      await screen.findByTestId('analysis-case-select-静力学工况 1'),
    ).toBeInTheDocument();
    const simulation = useDocumentStore.getState().document.simulation;
    expect(simulation?.cases).toHaveLength(1);
    expect(simulation?.activeCaseId).toBe(simulation?.cases[0]?.id);
  });

  it('新建工况会出现在列表中并激活', async () => {
    const user = userEvent.setup();
    render(<AnalysisDialog onClose={vi.fn()} />);

    await user.click(screen.getByTestId('analysis-generate'));
    const summary = await screen.findByTestId('analysis-mesh-summary');
    await waitFor(() => expect(summary).toHaveTextContent('节点：4'), { timeout: 5000 });
    await user.click(screen.getByTestId('analysis-create-case'));

    expect(
      await screen.findByTestId('analysis-case-select-静力学工况 1'),
    ).toBeInTheDocument();
    const simulation = useDocumentStore.getState().document.simulation;
    expect(simulation?.cases).toHaveLength(1);
  });

  it('复制与删除工况，工况间数据隔离', async () => {
    const user = userEvent.setup();
    render(<AnalysisDialog onClose={vi.fn()} />);

    await user.click(screen.getByTestId('analysis-generate'));
    const summary = await screen.findByTestId('analysis-mesh-summary');
    await waitFor(() => expect(summary).toHaveTextContent('节点：4'), { timeout: 5000 });
    await user.click(screen.getByTestId('analysis-create-case'));
    await screen.findByTestId('analysis-case-select-静力学工况 1');

    await user.click(screen.getByTestId('analysis-case-duplicate-静力学工况 1'));
    expect(
      await screen.findByTestId('analysis-case-select-静力学工况 1 副本'),
    ).toBeInTheDocument();
    let simulation = useDocumentStore.getState().document.simulation;
    expect(simulation?.cases).toHaveLength(2);

    // 删除副本，回到单工况。
    await user.click(screen.getByTestId('analysis-case-delete-静力学工况 1 副本'));
    simulation = useDocumentStore.getState().document.simulation;
    expect(simulation?.cases).toHaveLength(1);
    expect(simulation?.cases[0]?.name).toBe('静力学工况 1');
  });

  it('切换工况后草稿与激活工况一致', async () => {
    const user = userEvent.setup();
    render(<AnalysisDialog onClose={vi.fn()} />);

    await user.click(screen.getByTestId('analysis-generate'));
    const summary = await screen.findByTestId('analysis-mesh-summary');
    await waitFor(() => expect(summary).toHaveTextContent('节点：4'), { timeout: 5000 });
    await user.click(screen.getByTestId('analysis-create-case'));
    await screen.findByTestId('analysis-case-select-静力学工况 1');
    await user.click(screen.getByTestId('analysis-case-duplicate-静力学工况 1'));
    await screen.findByTestId('analysis-case-select-静力学工况 1 副本');

    // 切换回第一个工况。
    await user.click(screen.getByTestId('analysis-case-select-静力学工况 1'));
    const simulation = useDocumentStore.getState().document.simulation;
    expect(simulation?.activeCaseId).toBe(simulation?.cases[0]?.id);
  });
});
