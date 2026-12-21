/**
 * 分析工况编辑的纯函数（核心领域层，阶段 9）。
 *
 * 界面只通过这些函数增删边界条件与载荷：
 * - 所有新增项都带稳定 ID，且施加面组非空；
 * - 载荷数值必须有限，压力必须为正；
 * - 不认识的类型不会被静默保留，编辑入口只接受受支持的类型。
 *
 * 单位：力 N，压力 MPa（= N/mm²），与 MeshData / 求解器输入保持一致。
 */

import { createId } from '../types/document';
import { hashText } from '../cad/signature';
import type {
  BoundaryCondition,
  FixedSupport,
  ForceLoad,
  Load,
  PressureLoad,
  SimulationCase,
  SimulationState,
} from './types';
import type { PersistedSimulationResult } from './resultModel';
import type { Vec3 } from '../types/document';

/** 创建引用指定网格对象的空工况。 */
export function createSimulationCase(meshObjectId: string, name = '静力学工况 1'): SimulationCase {
  const now = new Date().toISOString();
  return {
    id: createId('case'),
    name,
    meshObjectId,
    boundaryConditions: [],
    loads: [],
    createdAt: now,
    modifiedAt: now,
  };
}

/** 更新工况最近修改时间。 */
export function touchCase(simulation: SimulationCase): SimulationCase {
  return { ...simulation, modifiedAt: new Date().toISOString() };
}

/**
 * 计算工况输入签名。
 *
 * 签名覆盖约束、载荷与求解设置的完整内容（不包含名称/描述等展示字段）：
 * 求解后修改任一项都会改变签名，从而使旧结果过期（1.1.0 B-06）。
 * 纯函数、顺序无关（先按 ID 排序），同一输入得到同一签名。
 */
export function computeCaseInputSignature(simulation: SimulationCase): string {
  const payload = {
    boundaryConditions: [...simulation.boundaryConditions]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((condition) => ({
        kind: condition.kind,
        tags: [...condition.faceGroupEntityTags].sort((a, b) => a - b),
      })),
    loads: [...simulation.loads]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((load) => ({
        kind: load.kind,
        tags: [...load.faceGroupEntityTags].sort((a, b) => a - b),
        ...(load.kind === 'force'
          ? { components: [...load.components] }
          : { value: (load as PressureLoad).value }),
      })),
    solverSettings: simulation.solverSettings ?? null,
  };
  return hashText(JSON.stringify(payload));
}

/** 重命名工况；名称去除首尾空白后必须非空，失败返回 null。 */
export function renameSimulationCase(
  simulation: SimulationCase,
  name: string,
): SimulationCase | null {
  const trimmed = name.trim();
  if (!trimmed) {
    return null;
  }
  return { ...simulation, name: trimmed, modifiedAt: new Date().toISOString() };
}

/**
 * 复制工况：新 ID、名称加「副本」后缀、约束与载荷重新生成 ID，
 * 复制结果不会复制求解结果（历史结果只属于原工况）。
 */
export function duplicateSimulationCase(source: SimulationCase): SimulationCase {
  const now = new Date().toISOString();
  return {
    ...source,
    id: createId('case'),
    name: `${source.name} 副本`,
    boundaryConditions: source.boundaryConditions.map((condition) => ({
      ...condition,
      id: createId('support'),
      faceGroupEntityTags: [...condition.faceGroupEntityTags],
    })),
    loads: source.loads.map((load) => ({
      ...load,
      id: createId(load.kind === 'force' ? 'force' : 'pressure'),
      ...(load.kind === 'force'
        ? { components: [...load.components] as Vec3 }
        : { faceGroupEntityTags: [...load.faceGroupEntityTags] }),
    })),
    createdAt: now,
    modifiedAt: now,
  };
}

/* ------------------------------------------------------------------ */
/* SimulationState（1.1.0 多工况容器）纯函数                            */
/* ------------------------------------------------------------------ */

/** 创建空的仿真状态（无工况、无结果）。 */
export function createEmptySimulationState(): SimulationState {
  return { cases: [], results: [] };
}

/** 取容器中指定 ID 的工况。 */
export function findCaseInState(
  state: SimulationState,
  caseId: string | undefined,
): SimulationCase | null {
  if (!caseId) {
    return null;
  }
  return state.cases.find((item) => item.id === caseId) ?? null;
}

/** 解析当前激活工况：activeCaseId 失效时回退到第一个工况。 */
export function resolveActiveCase(state: SimulationState): SimulationCase | null {
  const active = findCaseInState(state, state.activeCaseId);
  if (active) {
    return active;
  }
  return state.cases[0] ?? null;
}

/** 按 ID 就地更新一条工况；ID 不存在时返回原容器。 */
export function upsertCaseInState(
  state: SimulationState,
  simulation: SimulationCase,
): SimulationState {
  const exists = state.cases.some((item) => item.id === simulation.id);
  return {
    ...state,
    activeCaseId: simulation.id,
    cases: exists
      ? state.cases.map((item) => (item.id === simulation.id ? simulation : item))
      : [...state.cases, simulation],
  };
}

/** 设置激活工况；ID 不存在时不改变容器。 */
export function setActiveCaseInState(state: SimulationState, caseId: string): SimulationState {
  if (!state.cases.some((item) => item.id === caseId)) {
    return state;
  }
  return { ...state, activeCaseId: caseId };
}

/** 列出某工况的全部结果（按求解时间从新到旧）。 */
export function listCaseResults(
  state: SimulationState,
  caseId: string,
): PersistedSimulationResult[] {
  return state.results
    .filter((item) => item.caseId === caseId)
    .slice()
    .sort((a, b) => b.solvedAt.localeCompare(a.solvedAt));
}

/** 删除工况的返回值。 */
export interface RemoveCaseOutcome {
  state: SimulationState;
  /** 被删除的工况 ID。 */
  removedCaseId: string | null;
  /** 随工况一并删除的结果条数（固定策略：工况删除时结果一并删除）。 */
  removedResultCount: number;
}

/**
 * 从容器中删除指定工况及其全部结果。
 *
 * 这是固定行为而不是可选项：结果离开工况无法继续判定有效性，
 * 保留会产生悬空引用。该策略写入 docs/data-format.md。
 */
export function removeCaseFromState(state: SimulationState, caseId: string): RemoveCaseOutcome {
  const exists = state.cases.some((item) => item.id === caseId);
  if (!exists) {
    return { state, removedCaseId: null, removedResultCount: 0 };
  }
  const cases = state.cases.filter((item) => item.id !== caseId);
  const results = state.results.filter((item) => item.caseId !== caseId);
  const activeCaseId =
    state.activeCaseId === caseId ? (cases[0]?.id ?? undefined) : state.activeCaseId;
  return {
    state: { activeCaseId, cases, results },
    removedCaseId: caseId,
    removedResultCount: state.results.length - results.length,
  };
}

/** 追加一条求解结果到容器（不覆盖旧结果，历史可追溯）。 */
export function appendResultToState(
  state: SimulationState,
  result: PersistedSimulationResult,
): SimulationState {
  return { ...state, results: [...state.results, result] };
}

/** 删除一条结果；ID 不存在时返回原容器与 false。 */
export function removeResultFromState(
  state: SimulationState,
  resultId: string,
): { state: SimulationState; removed: boolean } {
  const results = state.results.filter((item) => item.resultId !== resultId);
  if (results.length === state.results.length) {
    return { state, removed: false };
  }
  return { state: { ...state, results }, removed: true };
}

/** 新增固定约束；未指定面组时返回原工况。 */
export function addFixedSupport(
  simulation: SimulationCase,
  faceGroupEntityTags: number[],
): SimulationCase {
  const tags = normalizeTags(faceGroupEntityTags);
  if (tags.length === 0) {
    return simulation;
  }
  const condition: FixedSupport = {
    id: createId('support'),
    kind: 'fixed-support',
    faceGroupEntityTags: tags,
  };
  return {
    ...simulation,
    boundaryConditions: [...simulation.boundaryConditions, condition],
  };
}

/** 新增集中力载荷；力向量必须全部有限。 */
export function addForceLoad(
  simulation: SimulationCase,
  faceGroupEntityTags: number[],
  components: Vec3,
): SimulationCase | null {
  const tags = normalizeTags(faceGroupEntityTags);
  if (tags.length === 0 || !components.every((value) => Number.isFinite(value))) {
    return null;
  }
  const load: ForceLoad = {
    id: createId('force'),
    kind: 'force',
    faceGroupEntityTags: tags,
    components: [...components] as Vec3,
  };
  return { ...simulation, loads: [...simulation.loads, load] };
}

/** 新增压力载荷；压力值必须有限且大于 0。 */
export function addPressureLoad(
  simulation: SimulationCase,
  faceGroupEntityTags: number[],
  value: number,
): SimulationCase | null {
  const tags = normalizeTags(faceGroupEntityTags);
  if (tags.length === 0 || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  const load: PressureLoad = {
    id: createId('pressure'),
    kind: 'pressure',
    faceGroupEntityTags: tags,
    value,
  };
  return { ...simulation, loads: [...simulation.loads, load] };
}

/** 删除一个边界条件或载荷；ID 不存在时返回原工况。 */
export function removeCaseItem(simulation: SimulationCase, itemId: string): SimulationCase {
  const boundaryConditions: BoundaryCondition[] = simulation.boundaryConditions.filter(
    (item) => item.id !== itemId,
  );
  const loads: Load[] = simulation.loads.filter((item) => item.id !== itemId);
  if (
    boundaryConditions.length === simulation.boundaryConditions.length &&
    loads.length === simulation.loads.length
  ) {
    return simulation;
  }
  return { ...simulation, boundaryConditions, loads };
}

/** 去重、排序并过滤无效面组 tag。 */
function normalizeTags(tags: readonly number[]): number[] {
  return [...new Set(tags)].filter((tag) => Number.isInteger(tag) && tag > 0).sort((a, b) => a - b);
}

/** 生成用于界面显示的载荷摘要（带单位）。 */
export function describeLoad(load: Load): string {
  const faces = load.faceGroupEntityTags.join(', ');
  if (load.kind === 'force') {
    const [x, y, z] = load.components;
    return `集中力 (${x}, ${y}, ${z}) N · 面组 ${faces}`;
  }
  return `压力 ${load.value} MPa · 面组 ${faces}`;
}

/** 生成用于界面显示的边界条件摘要。 */
export function describeBoundaryCondition(condition: BoundaryCondition): string {
  return `固定约束（全自由度）· 面组 ${condition.faceGroupEntityTags.join(', ')}`;
}
