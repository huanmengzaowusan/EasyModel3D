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
    checkGmsh: vi.fn(async () => ({
      ok: true,
      available: true,
      version: '4.13.1',
    })),
    generateMeshForObject: vi.fn(async () => {
      const { useDocumentStore: store } = await import('../../src/stores/documentStore');
      const { createSampleMeshObject } = await import('../helpers/projectFixtures');
      const meshObject = createSampleMeshObject();
      const state = store.getState();
      // 幂等写入：上一个测试的异步回调晚到时不会抛出重复 ID。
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

describe('分析前处理面板（阶段 9）', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
    useDocumentStore.getState().addObject(createBox());
    vi.clearAllMocks();
  });

  it('显示 Gmsh 状态与可网格化的实体对象', async () => {
    render(<AnalysisDialog onClose={vi.fn()} />);

    expect(await screen.findByTestId('analysis-gmsh-status')).toHaveTextContent('4.13.1');
    expect(screen.getByTestId('analysis-source-select')).toHaveTextContent('长方体 1');
    expect(screen.getByTestId('analysis-mesh-summary')).toHaveTextContent('尚未生成网格');
  });

  it('生成网格后展示节点数与面组，可添加约束并保存工况', async () => {
    const user = userEvent.setup();
    render(<AnalysisDialog onClose={vi.fn()} />);

    await user.click(screen.getByTestId('analysis-generate'));

    // 全量并行运行时 jsdom 环境创建开销大；网格摘要元素常驻，按测试 ID 等待
    // 会立即命中而不等异步网格生成，因此用 waitFor 等待网格数据出现。
    const summary = await screen.findByTestId('analysis-mesh-summary');
    await waitFor(() => expect(summary).toHaveTextContent('节点：4'), { timeout: 5000 });
    expect(screen.getByText(/面组 1/)).toBeInTheDocument();

    await user.click(await screen.findByRole('checkbox'));
    await user.click(await screen.findByTestId('analysis-add-support'));
    await user.click(await screen.findByTestId('analysis-save-case'));

    const simulation = useDocumentStore.getState().document.simulation;
    expect(simulation?.activeCaseId).toBe(simulation?.cases[0]?.id);
    expect(simulation?.cases[0]?.meshObjectId).toBe('mesh-1');
    expect(simulation?.cases[0]?.boundaryConditions).toHaveLength(1);
  });

  it('未选面组时添加载荷给出明确错误，不写入工况', async () => {
    const user = userEvent.setup();
    render(<AnalysisDialog onClose={vi.fn()} />);

    await user.click(screen.getByTestId('analysis-generate'));
    await screen.findByTestId('analysis-mesh-summary', {}, { timeout: 5000 });
    await user.click(await screen.findByTestId('analysis-add-force'));

    expect(screen.getByTestId('analysis-errors')).toHaveTextContent('请先选择面组');
    expect(useDocumentStore.getState().document.simulation).toBeUndefined();
  });
});
