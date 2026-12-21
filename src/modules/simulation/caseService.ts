/**
 * 分析工况应用服务（1.1.0 多工况）。
 *
 * 负责工况的引用完整性检查、增删改查、复制与切换。
 * 「可保存」与「可求解」是两个概念：结构合法即可保存草稿，
 * 缺少约束 / 载荷等求解前置条件只作为问题显示，不阻断保存。
 *
 * 固定策略：删除工况时同时删除该工况的全部求解结果
 * （结果离开工况无法判定有效性），写入 docs/data-format.md。
 */

import { computeObjectSignature } from '../../core/cad/signature';
import {
  computeCaseInputSignature,
  createEmptySimulationState,
  createSimulationCase,
  duplicateSimulationCase,
  findCaseInState,
  removeCaseFromState,
  renameSimulationCase,
  resolveActiveCase,
  setActiveCaseInState,
  touchCase,
  upsertCaseInState,
} from '../../core/simulation/caseEditor';
import {
  isKnownBoundaryConditionKind,
  isKnownLoadKind,
  type SimulationCase,
  type SimulationState,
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
  /** 保存后（新建或更新）的工况。 */
  savedCase?: SimulationCase;
}

/** 工况操作结果（创建 / 复制 / 删除 / 切换 / 重命名）。 */
export interface CaseOperationResult {
  ok: boolean;
  errors: string[];
  /** 面向状态栏的一句话说明。 */
  message?: string;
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

function getState(): { document: ProjectDocument; state: SimulationState } {
  const document = useDocumentStore.getState().document;
  return { document, state: document.simulation ?? createEmptySimulationState() };
}

function writeState(state: SimulationState): void {
  useDocumentStore.getState().setSimulation(state);
}

/** 列出工程中的全部工况（按创建顺序）。 */
export function listCases(): SimulationCase[] {
  return getState().state.cases;
}

/** 取当前激活工况；activeCaseId 失效时回退第一个工况。 */
export function getActiveCase(): SimulationCase | null {
  return resolveActiveCase(getState().state);
}

/** 按 ID 取工况。 */
export function getCaseById(caseId: string): SimulationCase | null {
  return findCaseInState(getState().state, caseId);
}

/** 切换当前激活工况。 */
export function setActiveCase(caseId: string): CaseOperationResult {
  const { state } = getState();
  if (!findCaseInState(state, caseId)) {
    return { ok: false, errors: [`工况不存在：${caseId}`] };
  }
  writeState(setActiveCaseInState(state, caseId));
  return { ok: true, errors: [], message: '已切换工况' };
}

/**
 * 创建引用指定网格的新工况并设为激活。
 *
 * 名称自动去重：与现有工况同名时追加序号。
 */
export function createCaseForMesh(
  meshObjectId: string,
  baseName?: string,
): CaseOperationResult & {
  createdCase?: SimulationCase;
} {
  const { document, state } = getState();
  const mesh = findMesh(document, meshObjectId);
  if (!mesh) {
    return { ok: false, errors: [`网格对象不存在：${meshObjectId}`] };
  }
  const existingNames = new Set(state.cases.map((item) => item.name));
  const name =
    baseName?.trim() ||
    (() => {
      const base = '静力学工况';
      let candidate = `${base} ${state.cases.length + 1}`;
      let index = state.cases.length + 1;
      while (existingNames.has(candidate)) {
        index += 1;
        candidate = `${base} ${index}`;
      }
      return candidate;
    })();
  const simulation = createSimulationCase(meshObjectId, name);
  writeState(upsertCaseInState(state, simulation));
  return {
    ok: true,
    errors: [],
    message: `已创建工况「${name}」`,
    createdCase: simulation,
  };
}

/** 重命名工况。 */
export function renameCase(caseId: string, name: string): CaseOperationResult {
  const { state } = getState();
  const target = findCaseInState(state, caseId);
  if (!target) {
    return { ok: false, errors: [`工况不存在：${caseId}`] };
  }
  const renamed = renameSimulationCase(target, name);
  if (!renamed) {
    return { ok: false, errors: ['工况名称不能为空'] };
  }
  writeState(upsertCaseInState(state, renamed));
  return { ok: true, errors: [], message: `已重命名为「${renamed.name}」` };
}

/** 复制工况（含约束与载荷；不复制求解结果）。 */
export function duplicateCase(
  caseId: string,
): CaseOperationResult & { createdCase?: SimulationCase } {
  const { state } = getState();
  const target = findCaseInState(state, caseId);
  if (!target) {
    return { ok: false, errors: [`工况不存在：${caseId}`] };
  }
  const copy = duplicateSimulationCase(target);
  writeState(upsertCaseInState(state, copy));
  return {
    ok: true,
    errors: [],
    message: `已复制为「${copy.name}」`,
    createdCase: copy,
  };
}

/** 删除工况；该工况的全部求解结果一并删除（固定策略，见 docs/data-format.md）。 */
export function deleteCase(caseId: string): CaseOperationResult {
  const { state } = getState();
  const outcome = removeCaseFromState(state, caseId);
  if (!outcome.removedCaseId) {
    return { ok: false, errors: [`工况不存在：${caseId}`] };
  }
  writeState(outcome.state);
  return {
    ok: true,
    errors: [],
    message:
      outcome.removedResultCount > 0
        ? `已删除工况及其 ${outcome.removedResultCount} 条求解结果`
        : '已删除工况',
  };
}

/** 列出工况引用网格的面组。 */
export function listSurfaceGroups(meshObjectId: string): SurfaceGroupOption[] {
  const mesh = findMesh(getState().document, meshObjectId);
  if (!mesh) {
    return [];
  }
  return mesh.mesh.surfaceGroups.map((group) => ({
    entityTag: group.entityTag,
    triangleCount: group.triangleIndices.length,
  }));
}

/**
 * 取得网格对应的工况草稿（已有工况时同时激活它）。
 *
 * 当前激活工况已引用该网格 → 直接返回；
 * 已有工况引用该网格 → 激活并返回第一条（不重复建）；
 * 否则返回一份未保存的新草稿，由界面「保存分析设置」落盘。
 */
export function ensureCaseForMesh(meshObjectId: string): SimulationCase {
  const { state } = getState();
  const active = resolveActiveCase(state);
  if (active && active.meshObjectId === meshObjectId) {
    return active;
  }
  const existing = state.cases.find((item) => item.meshObjectId === meshObjectId);
  if (existing) {
    writeState(setActiveCaseInState(state, existing.id));
    return existing;
  }
  return createSimulationCase(meshObjectId);
}

/** 校验指定工况的就绪性（供界面显示）；缺省校验当前激活工况。 */
export function validateCurrentCase(document?: ProjectDocument): SimulationValidationResult {
  const source = document ?? useDocumentStore.getState().document;
  const simState = source.simulation ?? createEmptySimulationState();
  const simulation = resolveActiveCase(simState);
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

/** 校验任意工况草稿的结构（不依赖激活状态）。 */
function validateCaseStructure(document: ProjectDocument, simulation: SimulationCase): string[] {
  const errors: string[] = [];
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
  return errors;
}

/**
 * 保存工况到工程（按 ID 新建或更新），并设为激活工况。
 *
 * 只拒绝结构性错误（引用失效、类型未知、面组不存在、非法数值）；
 * 求解就绪性由 validateCurrentCase 单独展示。
 */
export function saveSimulationCase(simulation: SimulationCase): SaveCaseResult {
  const document = useDocumentStore.getState().document;
  const simState = document.simulation ?? createEmptySimulationState();
  const errors = validateCaseStructure(document, simulation);
  if (errors.length > 0) {
    return { ok: false, errors, warnings: [] };
  }

  const previous = findCaseInState(simState, simulation.id);
  // 名称与其它工况冲突时拒绝（名称是工况列表里的主要标识）。
  const nameConflict = simState.cases.some(
    (item) => item.id !== simulation.id && item.name === simulation.name.trim(),
  );
  if (nameConflict) {
    return { ok: false, errors: [`已存在同名工况「${simulation.name.trim()}」`], warnings: [] };
  }

  const next = touchCase({ ...simulation, name: simulation.name.trim() });
  writeState(upsertCaseInState(simState, next));

  const validation = validateCurrentCase();
  const warnings = validation.issues.map((issue) => issue.message);
  if (previous && computeCaseInputSignature(previous) !== computeCaseInputSignature(next)) {
    warnings.push('该工况的输入已变化，已有求解结果将标记为过期');
  }
  return { ok: true, errors: [], warnings, savedCase: next };
}

/** 清空全部工况与结果（兼容入口：新建工程等场景使用 resetDocument）。 */
export function clearSimulationCase(): void {
  useDocumentStore.getState().setSimulation(undefined);
}
