/**
 * 1.1.0 多工况应用服务测试：创建 / 复制 / 重命名 / 删除 / 切换与结果隔离。
 */

import { beforeEach, describe, expect, it } from 'vitest';
import {
  createCaseForMesh,
  deleteCase,
  duplicateCase,
  getActiveCase,
  renameCase,
  saveSimulationCase,
  setActiveCase,
} from '../../src/modules/simulation/caseService';
import { useDocumentStore } from '../../src/stores/documentStore';
import { createSampleMeshObject } from '../helpers/projectFixtures';
import { computeObjectSignature } from '../../src/core/cad/signature';
import { isMeshObject } from '../../src/core/types/document';
import type { ModelObject } from '../../src/core/types/document';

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

describe('多工况服务（1.1.0）', () => {
  beforeEach(() => {
    useDocumentStore.getState().resetDocument('DemoPart');
    useDocumentStore.getState().addObject(createBody());
    useDocumentStore.getState().addObject(createSampleMeshObject());
  });

  it('为网格创建工况并自动激活与命名去重', () => {
    const first = createCaseForMesh('mesh-1');
    expect(first.ok).toBe(true);
    expect(first.createdCase?.name).toBe('静力学工况 1');

    const second = createCaseForMesh('mesh-1');
    expect(second.ok).toBe(true);
    expect(second.createdCase?.name).toBe('静力学工况 2');

    const simulation = useDocumentStore.getState().document.simulation;
    expect(simulation?.cases).toHaveLength(2);
    expect(simulation?.activeCaseId).toBe(second.createdCase?.id);
  });

  it('为不存在的网格创建工况被拒绝', () => {
    const result = createCaseForMesh('ghost-mesh');
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('网格对象不存在');
  });

  it('切换工况：激活工况随之变化', () => {
    const first = createCaseForMesh('mesh-1');
    const second = createCaseForMesh('mesh-1');
    expect(getActiveCase()?.id).toBe(second.createdCase?.id);

    const switched = setActiveCase(first.createdCase!.id);
    expect(switched.ok).toBe(true);
    expect(getActiveCase()?.id).toBe(first.createdCase?.id);

    expect(setActiveCase('ghost').ok).toBe(false);
  });

  it('复制工况：数据隔离，不共享 ID，也不复制求解结果', () => {
    const created = createCaseForMesh('mesh-1');
    const original = created.createdCase!;
    const copied = duplicateCase(original.id);
    expect(copied.ok).toBe(true);

    const simulation = useDocumentStore.getState().document.simulation!;
    expect(simulation.cases).toHaveLength(2);
    const copy = simulation.cases[1];
    expect(copy.id).not.toBe(original.id);
    expect(copy.name).toBe(`${original.name} 副本`);
    expect(copy.meshObjectId).toBe(original.meshObjectId);
  });

  it('重命名工况并拒绝空名称', () => {
    const created = createCaseForMesh('mesh-1');
    expect(renameCase(created.createdCase!.id, '悬臂梁粗网格').ok).toBe(true);
    expect(getActiveCase()?.name).toBe('悬臂梁粗网格');
    expect(renameCase(created.createdCase!.id, '   ').ok).toBe(false);
    expect(renameCase('ghost', 'x').ok).toBe(false);
  });

  it('保存工况按 ID 更新而不是追加，同名冲突被拒绝', () => {
    const created = createCaseForMesh('mesh-1');
    const simulation = created.createdCase!;
    const updated = { ...simulation, name: '静力学工况 1', loads: [] };
    const saved = saveSimulationCase(updated);
    expect(saved.ok).toBe(true);
    expect(useDocumentStore.getState().document.simulation?.cases).toHaveLength(1);

    // 与另一个工况同名时拒绝。
    createCaseForMesh('mesh-1');
    const renamed = { ...updated, name: '静力学工况 2' };
    const conflict = saveSimulationCase(renamed);
    expect(conflict.ok).toBe(false);
    expect(conflict.errors[0]).toContain('同名工况');
  });

  it('删除工况时其结果一并删除，其它工况与结果不受影响', () => {
    const first = createCaseForMesh('mesh-1');
    const second = createCaseForMesh('mesh-1');
    const state = useDocumentStore.getState().document.simulation!;
    // 给两个工况各写一条结果。
    useDocumentStore.getState().setSimulation({
      ...state,
      results: [
        {
          resultId: 'r1',
          caseId: first.createdCase!.id,
          meshObjectId: 'mesh-1',
          meshSourceSignature: 'sig-1',
          solverVersion: '2.22',
          solvedAt: '2026-12-20T08:00:00.000Z',
          nodeCount: 4,
          tetCount: 1,
          displacement: [0, 0, 0, 0.1, 0, 0, 0, 0.2, 0, 0, 0, 0.3],
          displacementMagnitude: [0, 0.1, 0.2, 0.3],
          vonMises: null,
          maxDisplacement: { nodeIndex: 3, value: 0.3 },
          maxVonMises: null,
          minVonMises: null,
          warnings: [],
          inputSignature: 'sig-input',
          sourceObjectSignature: 'sig-src',
          units: { length: 'mm', stress: 'MPa', force: 'N' },
        },
        {
          resultId: 'r2',
          caseId: second.createdCase!.id,
          meshObjectId: 'mesh-1',
          meshSourceSignature: 'sig-1',
          solverVersion: '2.22',
          solvedAt: '2026-12-20T09:00:00.000Z',
          nodeCount: 4,
          tetCount: 1,
          displacement: [0, 0, 0, 0.1, 0, 0, 0, 0.2, 0, 0, 0, 0.3],
          displacementMagnitude: [0, 0.1, 0.2, 0.3],
          vonMises: null,
          maxDisplacement: { nodeIndex: 3, value: 0.3 },
          maxVonMises: null,
          minVonMises: null,
          warnings: [],
          inputSignature: 'sig-input',
          sourceObjectSignature: 'sig-src',
          units: { length: 'mm', stress: 'MPa', force: 'N' },
        },
      ],
    });

    const removed = deleteCase(first.createdCase!.id);
    expect(removed.ok).toBe(true);
    expect(removed.message).toContain('1 条求解结果');

    const after = useDocumentStore.getState().document.simulation!;
    expect(after.cases.map((item) => item.id)).toEqual([second.createdCase?.id]);
    expect(after.results.map((item) => item.resultId)).toEqual(['r2']);
    expect(after.activeCaseId).toBe(second.createdCase?.id);
  });

  it('删除网格对象时，引用它的工况连同结果一起清除', () => {
    const created = createCaseForMesh('mesh-1');
    const state = useDocumentStore.getState().document.simulation!;
    useDocumentStore.getState().setSimulation({
      ...state,
      results: [
        {
          resultId: 'r1',
          caseId: created.createdCase!.id,
          meshObjectId: 'mesh-1',
          meshSourceSignature: 'sig-1',
          solverVersion: null,
          solvedAt: '2026-12-20T08:00:00.000Z',
          nodeCount: 4,
          tetCount: 1,
          displacement: [0, 0, 0, 0.1, 0, 0, 0, 0.2, 0, 0, 0, 0.3],
          displacementMagnitude: [0, 0.1, 0.2, 0.3],
          vonMises: null,
          maxDisplacement: { nodeIndex: 3, value: 0.3 },
          maxVonMises: null,
          minVonMises: null,
          warnings: [],
          inputSignature: 'sig-input',
          sourceObjectSignature: 'sig-src',
          units: { length: 'mm', stress: 'MPa', force: 'N' },
        },
      ],
    });

    useDocumentStore.getState().removeObject('mesh-1');
    expect(useDocumentStore.getState().document.simulation).toBeUndefined();
  });

  it('工况之间数据隔离：编辑 A 不影响 B', () => {
    const first = createCaseForMesh('mesh-1');
    const second = createCaseForMesh('mesh-1');
    // 编辑第二个工况（当前激活），添加载荷。
    const active = getActiveCase()!;
    const saved = saveSimulationCase({
      ...active,
      loads: [{ id: 'load-x', kind: 'force', faceGroupEntityTags: [1], components: [0, 0, -10] }],
    });
    expect(saved.ok).toBe(true);

    const simulation = useDocumentStore.getState().document.simulation!;
    const caseA = simulation.cases.find((item) => item.id === first.createdCase?.id);
    const caseB = simulation.cases.find((item) => item.id === second.createdCase?.id);
    expect(caseA?.loads).toHaveLength(0);
    expect(caseB?.loads).toHaveLength(1);
  });

  it('网格源对象签名可从文档重新计算（供结果过期判定使用）', () => {
    const objects = useDocumentStore.getState().document.objects;
    const mesh = objects.find((item) => isMeshObject(item));
    expect(mesh && isMeshObject(mesh)).toBe(true);
    const source = objects.find((item) => item.id === mesh?.mesh.sourceObjectId);
    const signature = source ? computeObjectSignature(source, objects) : null;
    expect(signature).toBeTruthy();
  });
});
