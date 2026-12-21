/**
 * 1.1.0 结果持久化集成测试：保存 → 重新打开 → 恢复结果面板，损坏结果隔离与导出闸门。
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  compareHistory,
  deleteResult,
  exportDisplacementCsv,
  getResultStatus,
  listHistory,
  restoreResultsFromDocument,
  resetResults,
  viewResult,
} from '../../src/modules/simulation/resultService';
import { useDocumentStore } from '../../src/stores/documentStore';
import { useResultStore } from '../../src/stores/resultStore';
import { loadProjectFile } from '../../src/core/project';
import { serializeProjectFile } from '../../src/core/project/serializer';
import { createPersistedResult } from '../../src/core/simulation/resultModel';
import {
  computeCaseInputSignature,
  createSimulationCase,
} from '../../src/core/simulation/caseEditor';
import { computeObjectSignature } from '../../src/core/cad/signature';
import { createSampleMeshObject } from '../helpers/projectFixtures';
import type { ModelObject, ProjectDocument } from '../../src/core/types/document';

function createBody(): ModelObject {
  return {
    id: 'body-1',
    name: '长方体',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: { width: 10, height: 5, depth: 2 },
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId: null,
    visible: true,
  };
}

function buildPersisted(document: ProjectDocument, caseId: string) {
  const meshObject = document.objects.find((item) => item.kind === 'mesh') as Extract<
    ModelObject,
    { kind: 'mesh' }
  >;
  const sourceObject = document.objects.find((item) => item.id === meshObject.mesh.sourceObjectId);
  return createPersistedResult(
    {
      meshObjectId: meshObject.id,
      meshSourceSignature: meshObject.mesh.sourceSignature,
      solverVersion: '2.22',
      solvedAt: '2026-12-20T08:00:00.000Z',
      nodeCount: meshObject.mesh.nodeCount,
      tetCount: meshObject.mesh.tetCount,
      displacement: new Array<number>(3 * meshObject.mesh.nodeCount).fill(0),
      displacementMagnitude: new Array<number>(meshObject.mesh.nodeCount).fill(0),
      vonMises: new Array<number>(meshObject.mesh.nodeCount).fill(1),
      maxDisplacement: { nodeIndex: 0, value: 0 },
      maxVonMises: { nodeIndex: 0, value: 1 },
      minVonMises: { nodeIndex: 0, value: 1 },
      warnings: [],
    },
    {
      resultId: 'result-1',
      caseId,
      inputSignature: 'sig-input-must-match',
      sourceObjectSignature: sourceObject
        ? computeObjectSignature(sourceObject, document.objects)
        : meshObject.mesh.sourceSignature,
    },
  );
}

describe('结果持久化与恢复（1.1.0）', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
    useDocumentStore.getState().addObject(createBody());
    useDocumentStore.getState().addObject(createSampleMeshObject());
    useResultStore.getState().clearResult();
  });

  it('带结果的工程保存后重新打开，结果完整恢复且判定有效', () => {
    const caseDefinition = { ...createSimulationCase('mesh-1', '工况'), id: 'case-1' };
    const persisted = buildPersisted(useDocumentStore.getState().document, 'case-1');
    persisted.inputSignature = computeCaseInputSignature(caseDefinition);
    useDocumentStore.getState().setSimulation({
      activeCaseId: 'case-1',
      cases: [caseDefinition],
      results: [persisted],
    });

    // 保存 → 重新打开（完整打开流程）。
    const text = serializeProjectFile(useDocumentStore.getState().document);
    const loaded = loadProjectFile(text);
    expect(loaded.ok).toBe(true);
    useDocumentStore.getState().loadDocument(loaded.document!, 'D:/demo.em3d');

    const restored = useDocumentStore.getState().document.simulation?.results[0];
    expect(restored).toBeDefined();
    expect(restored?.displacement).toEqual(persisted.displacement);
    expect(restored?.units).toEqual({ length: 'mm', stress: 'MPa', force: 'N' });
    expect(getResultStatus(restored!).status).toBe('valid');
  });

  it('重新打开工程后结果面板恢复最近一条结果', () => {
    const caseDefinition = { ...createSimulationCase('mesh-1', '工况'), id: 'case-1' };
    const persisted = buildPersisted(useDocumentStore.getState().document, 'case-1');
    persisted.inputSignature = computeCaseInputSignature(caseDefinition);
    useDocumentStore.getState().setSimulation({
      activeCaseId: 'case-1',
      cases: [caseDefinition],
      results: [persisted],
    });

    expect(useResultStore.getState().result).toBeNull();
    restoreResultsFromDocument();
    expect(useResultStore.getState().result?.resultId).toBe('result-1');
  });

  it('没有结果时恢复入口清空结果面板', () => {
    restoreResultsFromDocument();
    expect(useResultStore.getState().result).toBeNull();
  });

  it('源几何修改后恢复的结果过期，云图不显示且导出被拒绝', () => {
    const caseDefinition = { ...createSimulationCase('mesh-1', '工况'), id: 'case-1' };
    const persisted = buildPersisted(useDocumentStore.getState().document, 'case-1');
    persisted.inputSignature = computeCaseInputSignature(caseDefinition);
    useDocumentStore.getState().setSimulation({
      activeCaseId: 'case-1',
      cases: [caseDefinition],
      results: [persisted],
    });

    // 修改源对象（变换变化 → 签名变化）。
    const body = useDocumentStore.getState().document.objects.find((item) => item.id === 'body-1')!;
    useDocumentStore.getState().updateObjectTransform(body.id, {
      position: [5, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
    });

    restoreResultsFromDocument();
    const displayed = useResultStore.getState().result;
    expect(displayed?.resultId).toBe('result-1');
    const status = getResultStatus(displayed!);
    expect(status.status).toBe('stale');
    expect(status.reason).toContain('来源对象');

    return exportDisplacementCsv().then((outcome) => {
      expect(outcome.ok).toBe(false);
      expect(outcome.errors[0]).toContain('结果不可导出');
    });
  });

  it('载荷变化后结果过期', () => {
    const caseDefinition = { ...createSimulationCase('mesh-1', '工况'), id: 'case-1' };
    const persisted = buildPersisted(useDocumentStore.getState().document, 'case-1');
    persisted.inputSignature = computeCaseInputSignature(caseDefinition);
    useDocumentStore.getState().setSimulation({
      activeCaseId: 'case-1',
      cases: [caseDefinition],
      results: [persisted],
    });

    // 修改载荷后签名变化。
    const modified = {
      ...caseDefinition,
      loads: [
        {
          id: 'load-9',
          kind: 'force' as const,
          faceGroupEntityTags: [1],
          components: [0, -999, 0] as [number, number, number],
        },
      ],
    };
    useDocumentStore.getState().setSimulation({
      activeCaseId: 'case-1',
      cases: [modified],
      results: [persisted],
    });
    const status = getResultStatus(persisted);
    expect(status.status).toBe('stale');
    expect(status.reason).toContain('约束、载荷');
  });

  it('仅改变对象显隐等工程显示字段不会使结果过期', () => {
    const caseDefinition = { ...createSimulationCase('mesh-1', '工况'), id: 'case-1' };
    const persisted = buildPersisted(useDocumentStore.getState().document, 'case-1');
    persisted.inputSignature = computeCaseInputSignature(caseDefinition);
    useDocumentStore.getState().setSimulation({
      activeCaseId: 'case-1',
      cases: [caseDefinition],
      results: [persisted],
    });

    // 显隐、对象名称、工程名称不属于签名来源。
    useDocumentStore.getState().setObjectVisibility('body-1', false);
    useDocumentStore.getState().setObjectName('body-1', '改名了');
    useDocumentStore.getState().setProjectName('新工程名');
    expect(getResultStatus(persisted).status).toBe('valid');
  });

  it('历史列表从新到旧，可查看与删除，对比给出极值差', () => {
    const caseDefinition = { ...createSimulationCase('mesh-1', '工况'), id: 'case-1' };
    const first = buildPersisted(useDocumentStore.getState().document, 'case-1');
    first.inputSignature = computeCaseInputSignature(caseDefinition);
    const second = {
      ...first,
      resultId: 'result-2',
      solvedAt: '2026-12-20T09:00:00.000Z',
      maxDisplacement: { nodeIndex: 0, value: 2 },
      displacement: new Array<number>(first.displacement.length).fill(0.5),
    };
    useDocumentStore.getState().setSimulation({
      activeCaseId: 'case-1',
      cases: [caseDefinition],
      results: [first, second],
    });

    expect(listHistory().map((item) => item.resultId)).toEqual(['result-2', 'result-1']);

    // 查看历史结果。
    const view = viewResult('result-1');
    expect(view.ok).toBe(true);
    expect(useResultStore.getState().result?.resultId).toBe('result-1');

    // 对比两次结果。
    const comparison = compareHistory('result-1', 'result-2');
    expect(comparison.ok).toBe(true);
    expect(comparison.comparison?.sameGrid).toBe(true);
    expect(comparison.comparison?.maxDisplacementDelta).toBeCloseTo(2, 10);

    // 删除正在显示的结果会清空面板。
    const removed = deleteResult('result-1');
    expect(removed.ok).toBe(true);
    expect(useResultStore.getState().result).toBeNull();
    expect(listHistory().map((item) => item.resultId)).toEqual(['result-2']);
  });

  it('resetResults 清空结果与日志', () => {
    useResultStore
      .getState()
      .setResult(buildPersisted(useDocumentStore.getState().document, 'case-1'), 'log');
    resetResults();
    expect(useResultStore.getState().result).toBeNull();
    expect(useResultStore.getState().log).toBeNull();
  });
});
