import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ResultsDialog } from '../../src/components/ResultsDialog/ResultsDialog';
import { useDocumentStore } from '../../src/stores/documentStore';
import { useResultStore } from '../../src/stores/resultStore';
import { buildSimulationResult, createPersistedResult } from '../../src/core/simulation/resultModel';
import { computeCaseInputSignature, createSimulationCase } from '../../src/core/simulation/caseEditor';
import type { ParsedSolverResult } from '../../src/core/simulation/solverTypes';
import { createSampleMeshObject } from '../helpers/projectFixtures';
import type { MeshModelObject } from '../../src/core/types/document';

vi.mock('../../src/modules/simulation/resultService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/modules/simulation/resultService')>();
  return {
    ...actual,
    exportDisplacementCsv: vi.fn(async () => ({
      ok: true,
      canceled: false,
      filePath: 'C:/out/位移.csv',
      errors: [],
    })),
    exportStressCsv: vi.fn(async () => ({
      ok: true,
      canceled: false,
      filePath: 'C:/out/应力.csv',
      errors: [],
    })),
    exportAnalysisReport: vi.fn(async () => ({
      ok: true,
      canceled: false,
      filePath: 'C:/out/报告.md',
      errors: [],
    })),
  };
});

const meshObject: MeshModelObject = createSampleMeshObject();

/** 用夹具网格构建一个带位移与应力的真实结果对象。 */
function buildFixtureResult() {
  const mesh = meshObject.mesh;
  const parsed: ParsedSolverResult = {
    stepCount: 1,
    displacement: {
      name: 'DISP',
      components: ['D1', 'D2', 'D3'],
      rows: Array.from({ length: mesh.nodeCount }, (_, index) => ({
        entityId: index + 1,
        values: [0.01 * (index + 1), 0, 0],
      })),
    },
    stress: {
      name: 'STRESS',
      components: ['SXX', 'SYY', 'SZZ', 'SXY', 'SXZ', 'SYZ'],
      rows: [{ entityId: 1, values: [12.5, 0, 0, 0, 0, 0] }],
    },
    maxDisplacementMagnitude: { entityId: mesh.nodeCount, value: 0.04 },
    warnings: [],
  };
  const built = buildSimulationResult(parsed, mesh, {
    meshObjectId: meshObject.id,
    solverVersion: '2.22',
    solvedAt: '2026-12-20T08:00:00.000Z',
  });
  if (!built.ok) {
    throw new Error(built.errors.join(';'));
  }
  return built.value;
}

/** 把会话结果包装成与工程工况绑定的持久化结果，并写入工程仿真状态。 */
function setupStore(result: ReturnType<typeof buildFixtureResult> | null) {
  const store = useResultStore.getState();
  if (result) {
    const caseDefinition = {
      ...createSimulationCase(meshObject.id, '静力学工况'),
      id: 'case-1',
    };
    const persisted = createPersistedResult(result, {
      resultId: 'result-1',
      caseId: caseDefinition.id,
      inputSignature: computeCaseInputSignature(caseDefinition),
      sourceObjectSignature: meshObject.mesh.sourceSignature,
    });
    useDocumentStore.getState().setSimulation({
      activeCaseId: caseDefinition.id,
      cases: [caseDefinition],
      results: [persisted],
    });
    store.setResult(persisted, 'solver log text');
  } else {
    useDocumentStore.getState().setSimulation(undefined);
    store.clearResult();
  }
}

describe('分析结果面板（阶段 11）', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
    useDocumentStore.getState().addObject(meshObject);
    vi.clearAllMocks();
  });

  it('没有结果时显示空态与操作指引', () => {
    setupStore(null);
    render(<ResultsDialog onClose={vi.fn()} />);
    expect(screen.getByTestId('results-empty')).toHaveTextContent('还没有求解结果');
  });

  it('显示求解信息与极值，节点号按 1 基显示', () => {
    setupStore(buildFixtureResult());
    render(<ResultsDialog onClose={vi.fn()} />);

    expect(screen.getByTestId('results-summary')).toHaveTextContent('CalculiX 2.22');
    expect(screen.getByTestId('results-summary')).toHaveTextContent('长度 mm · 应力 MPa');
    // 位移最大的是节点 4（索引 3）。
    expect(screen.getByTestId('results-extremes')).toHaveTextContent('最大合位移');
    expect(screen.getByTestId('results-extremes')).toHaveTextContent('节点 4');
    expect(screen.getByTestId('results-extremes')).toHaveTextContent('最大 von Mises');
  });

  it('切换场量与变形比例，云图开关写入结果状态', async () => {
    const user = userEvent.setup();
    setupStore(buildFixtureResult());
    render(<ResultsDialog onClose={vi.fn()} />);

    // 默认显示位移量值范围。
    expect(screen.getByTestId('results-display')).toHaveTextContent('位移量值');

    await user.selectOptions(screen.getByTestId('results-field'), 'von-mises');
    expect(useResultStore.getState().field).toBe('von-mises');
    expect(screen.getByTestId('results-display')).toHaveTextContent('MPa');

    const scale = screen.getByTestId('results-scale') as HTMLInputElement;
    // React 受控 range 输入：必须通过原生 value setter 赋值再派发 input 事件。
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    nativeSetter?.call(scale, '5');
    scale.dispatchEvent(new Event('input', { bubbles: true }));
    expect(useResultStore.getState().deformationScale).toBeCloseTo(5, 6);

    await user.click(screen.getByTestId('results-scale-real'));
    expect(useResultStore.getState().deformationScale).toBe(1);

    await user.click(screen.getByTestId('results-overlay-toggle'));
    expect(useResultStore.getState().overlayVisible).toBe(false);
  });

  it('导出按钮调用导出服务并显示结果路径', async () => {
    const user = userEvent.setup();
    setupStore(buildFixtureResult());
    render(<ResultsDialog onClose={vi.fn()} />);

    await user.click(screen.getByTestId('results-export-displacement'));
    await waitFor(() =>
      expect(screen.getByTestId('results-status')).toHaveTextContent('位移.csv'),
    );

    await user.click(screen.getByTestId('results-export-report'));
    await waitFor(() =>
      expect(screen.getByTestId('results-status')).toHaveTextContent('报告.md'),
    );
  });

  it('没有应力结果时应力导出与 von Mises 场量不可用', () => {
    const result = buildFixtureResult();
    setupStore({ ...result, vonMises: null, maxVonMises: null, minVonMises: null });
    render(<ResultsDialog onClose={vi.fn()} />);

    expect(screen.getByTestId('results-export-stress')).toBeDisabled();
    const option = screen.getByRole('option', { name: /von Mises/ }) as HTMLOptionElement;
    expect(option.disabled).toBe(true);
  });

  it('网格被删除时显示过期警告并禁用导出', () => {
    useDocumentStore.getState().resetDocument('DemoPart');
    setupStore(buildFixtureResult());
    render(<ResultsDialog onClose={vi.fn()} />);

    expect(screen.getByTestId('results-stale')).toHaveTextContent('已被删除');
    expect(screen.getByTestId('results-export-displacement')).toBeDisabled();
    expect(screen.getByTestId('results-export-report')).toBeDisabled();
  });
});
