/**
 * 分析工况应用服务（阶段 9）。
 *
 * 负责工况的引用完整性检查、保存与就绪性展示。
 * 「可保存」与「可求解」是两个概念：结构合法即可保存草稿，
 * 缺少约束 / 载荷等求解前置条件只作为问题显示，不阻断保存。
 */

import { computeObjectSignature } from '../../core/cad/signature';
import { createSimulationCase } from '../../core/simulation/caseEditor';
import {
  isKnownBoundaryConditionKind,
  isKnownLoadKind,
  type SimulationCase,
} from '../../core/simulation/types';
import {
  isMeshObject,
  type MeshModelObject,
  type ProjectDocument,
} from '../../core/types/document';
import {
  validateSimulation,
  type SimulationValidationResult,
} from '../../core/simulation/validator';
import { useDocumentStore } from '../../stores/documentStore';
import { materialService } from '../materials/materialService';

/** 工况保存结果。 */
export interface SaveCaseResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

/** 面组选项（供界面选择约束 / 载荷施加目标）。 */
export interface SurfaceGroupOption {
  entityTag: number;
  triangleCount: number;
}

function findMesh(document: ProjectDocument, meshObjectId: string): MeshModelObject | null {
  const object = document.objects.find((item) => item.id === meshObjectId);
  return object && isMeshObject(object) ? object : null;
}

/** 列出工况引用网格的面组。 */
export function listSurfaceGroups(meshObjectId: string): SurfaceGroupOption[] {
  const mesh = findMesh(useDocumentStore.getState().document, meshObjectId);
  if (!mesh) {
    return [];
  }
  return mesh.mesh.surfaceGroups.map((group) => ({
    entityTag: group.entityTag,
    triangleCount: group.triangleIndices.length,
  }));
}

/** 取得网格对应的工况；不存在时按该网格创建一份未保存的草稿。 */
export function ensureCaseForMesh(meshObjectId: string): SimulationCase {
  const current = useDocumentStore.getState().document.simulation;
  if (current && current.meshObjectId === meshObjectId) {
    return current;
  }
  return createSimulationCase(meshObjectId);
}

/** 校验当前文档工况的就绪性（供界面显示）。 */
export function validateCurrentCase(document?: ProjectDocument): SimulationValidationResult {
  const source = document ?? useDocumentStore.getState().document;
  const simulation = source.simulation ?? null;
  const meshObject = simulation ? findMesh(source, simulation.meshObjectId) : null;
  const sourceObject = meshObject
    ? (source.objects.find((item) => item.id === meshObject.mesh.sourceObjectId) ?? null)
    : null;
  const sourceSignature = sourceObject
    ? computeObjectSignature(sourceObject, source.objects)
    : null;
  const material = sourceObject?.materialId ? materialService.get(sourceObject.materialId) : null;

  return validateSimulation({
    simulation,
    meshObject,
    sourceObject,
    sourceSignature,
    materialExists: material !== null,
    materialHasDensity:
      material !== null &&
      Number.isFinite(material.properties.density) &&
      material.properties.density > 0,
  });
}

/**
 * 保存工况到工程。
 *
 * 只拒绝结构性错误（引用失效、类型未知、面组不存在、非法数值）；
 * 求解就绪性由 validateCurrentCase 单独展示。
 */
export function saveSimulationCase(simulation: SimulationCase): SaveCaseResult {
  const document = useDocumentStore.getState().document;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!simulation.name.trim()) {
    errors.push('工况名称不能为空');
  }
  const mesh = findMesh(document, simulation.meshObjectId);
  if (!mesh) {
    errors.push(`工况引用的网格对象不存在：${simulation.meshObjectId}`);
  }

  for (const condition of simulation.boundaryConditions) {
    if (!isKnownBoundaryConditionKind(condition.kind)) {
      errors.push(`不支持的边界条件类型「${String(condition.kind)}」，已拒绝保存`);
      continue;
    }
    if (condition.faceGroupEntityTags.length === 0) {
      errors.push(`固定约束「${condition.id}」没有指定面组`);
    }
  }
  for (const load of simulation.loads) {
    if (!isKnownLoadKind(load.kind)) {
      errors.push(`不支持的载荷类型「${String(load.kind)}」，已拒绝保存`);
      continue;
    }
    if (load.faceGroupEntityTags.length === 0) {
      errors.push(`载荷「${load.id}」没有指定面组`);
    }
    if (load.kind === 'force' && !load.components.every((value) => Number.isFinite(value))) {
      errors.push(`集中力「${load.id}」包含无效数值`);
    }
    if (load.kind === 'pressure' && (!Number.isFinite(load.value) || load.value <= 0)) {
      errors.push(`压力「${load.id}」必须大于 0 MPa`);
    }
  }

  if (mesh) {
    const validTags = new Set(mesh.mesh.surfaceGroups.map((group) => group.entityTag));
    for (const item of [...simulation.boundaryConditions, ...simulation.loads]) {
      const missing = item.faceGroupEntityTags.filter((tag) => !validTags.has(tag));
      if (missing.length > 0) {
        errors.push(`「${item.id}」引用了不存在的面组：${missing.join(', ')}`);
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors, warnings };
  }

  const validation = validateCurrentCase(document);
  warnings.push(...validation.issues.map((issue) => issue.message));
  useDocumentStore.getState().setSimulation(simulation);
  return { ok: true, errors: [], warnings };
}

/** 清除当前工况。 */
export function clearSimulationCase(): void {
  useDocumentStore.getState().setSimulation(undefined);
}
