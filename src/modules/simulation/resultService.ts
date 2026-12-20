/**
 * 分析结果应用服务（1.1.0）。
 *
 * 求解 → 结果建模 → 持久化到工程 → 状态保存 → 视口云图 → 导出（CSV / 报告）的统一入口。
 * 界面与命令层只通过本服务访问结果能力；本服务不伪造任何结果，
 * 求解失败、结果与网格不一致、结果过期时都给出明确错误。
 *
 * 1.1.0 新增：
 * - 求解成功后结果与工况绑定并写入工程（solution history，可追溯）；
 * - 打开工程后自动恢复激活工况的最近结果面板（云图仅对有效结果显示）；
 * - 结果有效性统一由 evaluateResultStatus 判定，过期结果禁止导出；
 * - 同一工况保留多次求解记录，可查看历史与极值对比。
 */

import type { BufferGeometry } from 'three';
import {
  buildSimulationResult,
  comparePersistedResults,
  createPersistedResult,
  evaluateResultStatus,
  type PersistedSimulationResult,
  type ResultComparison,
  type ResultStatusEvaluation,
} from '../../core/simulation/resultModel';
import {
  computeCaseInputSignature,
  listCaseResults,
  removeResultFromState,
} from '../../core/simulation/caseEditor';
import {
  buildDisplacementCsv,
  buildStressCsv,
} from '../../core/postprocess/csvExport';
import { buildAnalysisReport } from '../../core/postprocess/report';
import { createResultSurfaceGeometry } from '../../engines/geometry/resultDisplayGeometry';
import { getSimulationBridge } from '../../core/ipc/bridge';
import { computeObjectSignature } from '../../core/cad/signature';
import { createId, isMeshObject, type ProjectDocument } from '../../core/types/document';
import { solveCase, type SolveCaseResult } from './simulationService';
import { useDocumentStore } from '../../stores/documentStore';
import { useResultStore } from '../../stores/resultStore';
import { materialService } from '../materials/materialService';
import { viewportController } from '../viewport/viewportController';
import type { AppErrorCode } from '../../core/errors/appError';

/** 求解并保存结果的界面结果。 */
export interface SolveOutcome {
  ok: boolean;
  /** 失败归类（1.0.1 错误处理规范），成功时不存在。 */
  errorCode?: AppErrorCode;
  errors: string[];
  warnings: string[];
  result?: PersistedSimulationResult;
  /** 用于状态栏的一句话摘要。 */
  message?: string;
}

/** 导出操作的界面结果。 */
export interface ExportOutcome {
  ok: boolean;
  canceled: boolean;
  filePath?: string;
  errors: string[];
}

/** 当前正在显示云图的网格对象 ID；切换结果或清除时用于撤销旧覆盖层。 */
let activeOverlayObjectId: string | null = null;

/** 清除当前云图覆盖层。 */
export function clearResultOverlay(): void {
  if (activeOverlayObjectId !== null) {
    viewportController.setResultOverlay(activeOverlayObjectId, null);
    activeOverlayObjectId = null;
  }
}

/**
 * 把当前结果状态同步到三维视口。
 *
 * 无结果、云图被隐藏、网格对象缺失或结果过期时清除覆盖层；
 * 场量与变形比例变化时重建几何（原始工程数据不受影响）。
 */
export function syncResultOverlay(): void {
  const { result, field, deformationScale, overlayVisible } = useResultStore.getState();
  if (!result || !overlayVisible) {
    clearResultOverlay();
    return;
  }
  const status = evaluateResultStatus(result, buildStatusContext(result));
  if (status.status !== 'valid') {
    clearResultOverlay();
    return;
  }
  const built = createResultSurfaceGeometry(
    findMeshObject(useDocumentStore.getState().document, result.meshObjectId)!.mesh,
    result,
    field,
    deformationScale,
  );
  if (!built) {
    clearResultOverlay();
    return;
  }
  if (activeOverlayObjectId !== null && activeOverlayObjectId !== result.meshObjectId) {
    viewportController.setResultOverlay(activeOverlayObjectId, null);
  }
  viewportController.setResultOverlay(result.meshObjectId, built.geometry);
  activeOverlayObjectId = result.meshObjectId;
}

function findMeshObject(document: ProjectDocument, objectId: string) {
  const object = document.objects.find((item) => item.id === objectId);
  return object && isMeshObject(object) ? object : null;
}

/** 求解当前激活工况并把真实结果写入工程、结果状态与视口。 */
export async function solveAndStore(): Promise<SolveOutcome> {
  const document = useDocumentStore.getState().document;
  const simState = document.simulation;
  if (!simState || simState.cases.length === 0) {
    return {
      ok: false,
      errors: ['尚未创建分析工况，请先在「分析 → 前处理」创建工况'],
      warnings: [],
    };
  }
  const outcome: SolveCaseResult = await solveCase(document);
  if (!outcome.ok || !outcome.result) {
    useResultStore.getState().setLog(outcome.log ?? null);
    return {
      ok: false,
      errorCode: outcome.errorCode,
      errors: outcome.errors,
      warnings: outcome.warnings,
    };
  }

  const targetCaseId = outcome.caseId;
  const caseDefinition = simState.cases.find((item) => item.id === targetCaseId) ?? null;
  const meshObject = caseDefinition
    ? findMeshObject(document, caseDefinition.meshObjectId)
    : null;
  if (!caseDefinition || !meshObject) {
    useResultStore.getState().setLog(outcome.log ?? null);
    return {
      ok: false,
      errors: ['结果对应的工况或网格对象不存在，无法生成云图'],
      warnings: outcome.warnings,
    };
  }

  const built = buildSimulationResult(outcome.result, meshObject.mesh, {
    meshObjectId: meshObject.id,
    solverVersion: outcome.solverVersion ?? null,
  });
  if (!built.ok) {
    useResultStore.getState().setLog(outcome.log ?? null);
    return { ok: false, errors: built.errors, warnings: outcome.warnings };
  }

  // 持久化：结果与工况、输入签名、源对象签名绑定，随工程保存。
  const sourceObject = document.objects.find(
    (item) => item.id === meshObject.mesh.sourceObjectId,
  );
  const sourceObjectSignature = sourceObject
    ? computeObjectSignature(sourceObject, document.objects)
    : meshObject.mesh.sourceSignature;
  const persisted = createPersistedResult(built.value, {
    resultId: createId('result'),
    caseId: caseDefinition.id,
    inputSignature: computeCaseInputSignature(caseDefinition),
    sourceObjectSignature,
  });

  const current = useDocumentStore.getState();
  const nextState = current.document.simulation ?? { cases: [], results: [] };
  useDocumentStore
    .getState()
    .setSimulation({ ...nextState, results: [...nextState.results, persisted] });

  useResultStore.getState().setResult(persisted, outcome.log ?? null);
  syncResultOverlay();
  const solverText = persisted.solverVersion ? `CalculiX ${persisted.solverVersion}` : 'CalculiX';
  return {
    ok: true,
    errors: [],
    warnings: outcome.warnings,
    result: persisted,
    message: `${solverText} 求解完成：最大合位移 ${persisted.maxDisplacement.value.toFixed(4)} mm（工况「${caseDefinition.name}」）`,
  };
}

/* ------------------------------------------------------------------ */
/* 有效性判定与历史                                                     */
/* ------------------------------------------------------------------ */

/** 组装结果有效性判定所需的当前工程上下文。 */
function buildStatusContext(result: PersistedSimulationResult) {
  const document = useDocumentStore.getState().document;
  const simState = document.simulation;
  const caseDefinition = simState?.cases.find((item) => item.id === result.caseId) ?? null;
  const meshObject = findMeshObject(document, result.meshObjectId);
  const sourceObject = meshObject
    ? (document.objects.find((item) => item.id === meshObject.mesh.sourceObjectId) ?? null)
    : null;
  return {
    case: caseDefinition,
    mesh: meshObject?.mesh ?? null,
    currentCaseInputSignature: caseDefinition ? computeCaseInputSignature(caseDefinition) : null,
    currentSourceObjectSignature: sourceObject
      ? computeObjectSignature(sourceObject, document.objects)
      : null,
  };
}

/** 判定指定结果的当前有效性（供界面显示与导出闸门）。 */
export function getResultStatus(result: PersistedSimulationResult): ResultStatusEvaluation {
  return evaluateResultStatus(result, buildStatusContext(result));
}

/** 列出指定工况的全部历史结果（从新到旧）；缺省为激活工况。 */
export function listHistory(caseId?: string): PersistedSimulationResult[] {
  const simState = useDocumentStore.getState().document.simulation;
  if (!simState) {
    return [];
  }
  const target = caseId ?? resolveActiveCaseId(simState);
  return target ? listCaseResults(simState, target) : [];
}

function resolveActiveCaseId(simState: NonNullable<ProjectDocument['simulation']>): string | null {
  const active =
    simState.cases.find((item) => item.id === simState.activeCaseId) ?? simState.cases[0] ?? null;
  return active ? active.id : null;
}

/** 查看历史结果：写入结果面板并尝试恢复云图（过期结果不显示云图）。 */
export function viewResult(resultId: string): { ok: boolean; errors: string[] } {
  const all = useDocumentStore.getState().document.simulation?.results ?? [];
  const target = all.find((item) => item.resultId === resultId);
  if (!target) {
    return { ok: false, errors: [`结果不存在：${resultId}`] };
  }
  useResultStore.getState().setResult(target, null);
  syncResultOverlay();
  const status = getResultStatus(target);
  if (status.status !== 'valid') {
    return { ok: true, errors: [status.reason ?? '结果已过期'] };
  }
  return { ok: true, errors: [] };
}

/** 删除一条历史结果；若正在显示则清空结果面板。 */
export function deleteResult(resultId: string): { ok: boolean; errors: string[]; message?: string } {
  const current = useDocumentStore.getState();
  const simState = current.document.simulation;
  if (!simState) {
    return { ok: false, errors: ['工程中没有求解结果'] };
  }
  const outcome = removeResultFromState(simState, resultId);
  if (!outcome.removed) {
    return { ok: false, errors: [`结果不存在：${resultId}`] };
  }
  current.setSimulation(outcome.state);
  const displayed = useResultStore.getState().result;
  if (displayed?.resultId === resultId) {
    useResultStore.getState().clearResult();
    clearResultOverlay();
  }
  return { ok: true, errors: [], message: '已删除该条求解结果' };
}

/** 对比两条历史结果的极值与网格规模。 */
export function compareHistory(
  leftId: string,
  rightId: string,
): { ok: boolean; errors: string[]; comparison?: ResultComparison } {
  const all = useDocumentStore.getState().document.simulation?.results ?? [];
  const left = all.find((item) => item.resultId === leftId);
  const right = all.find((item) => item.resultId === rightId);
  if (!left || !right) {
    return { ok: false, errors: ['请选择两条要对比的历史结果'] };
  }
  return { ok: true, errors: [], comparison: comparePersistedResults(left, right) };
}

/* ------------------------------------------------------------------ */
/* 打开工程后的结果恢复                                                 */
/* ------------------------------------------------------------------ */

/**
 * 打开 / 新建工程后恢复结果面板。
 *
 * 有激活工况且存在历史结果 → 显示最近一条（过期则同步给出提示、不显示云图）；
 * 没有任何结果 → 清空结果面板。损坏结果由 evaluateResultStatus 隔离。
 */
export function restoreResultsFromDocument(): void {
  const history = listHistory();
  const latest = history[0];
  if (!latest) {
    resetResults();
    return;
  }
  useResultStore.getState().setResult(latest, null);
  syncResultOverlay();
  const status = getResultStatus(latest);
  if (status.status !== 'valid') {
    useResultStore.getState().setLog(status.reason ?? null);
  }
}

/* ------------------------------------------------------------------ */
/* 导出（仅有效结果）                                                   */
/* ------------------------------------------------------------------ */

/** 导出文件到磁盘（保存对话框 + 原子写入，文件操作在主进程）。 */
async function exportTextFile(
  content: string,
  defaultName: string,
): Promise<ExportOutcome> {
  const bridge = getSimulationBridge();
  if (!bridge) {
    return {
      ok: false,
      canceled: false,
      errors: ['当前环境没有桌面桥接，无法导出文件（请在 Electron 桌面端运行）'],
    };
  }
  const response = await bridge.exportResult(content, defaultName);
  if (!response.ok) {
    return { ok: false, canceled: false, errors: [response.error ?? '导出失败'] };
  }
  if (response.canceled) {
    return { ok: true, canceled: true, errors: [] };
  }
  return { ok: true, canceled: false, filePath: response.filePath, errors: [] };
}

function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, '_').trim() || '未命名工程';
}

/** 取当前显示结果；无效（过期/损坏/引用缺失）时返回明确错误，禁止导出。 */
function requireValidResult(): { result: PersistedSimulationResult } | { errors: string[] } {
  const { result } = useResultStore.getState();
  if (!result) {
    return { errors: ['当前没有可导出的求解结果'] };
  }
  const status = getResultStatus(result);
  if (status.status !== 'valid') {
    return { errors: [`结果不可导出：${status.reason ?? '结果已过期'}。请重新求解后再导出`] };
  }
  return { result };
}

/** 导出节点位移 CSV（mm）。 */
export async function exportDisplacementCsv(): Promise<ExportOutcome> {
  const checked = requireValidResult();
  if ('errors' in checked) {
    return { ok: false, canceled: false, errors: checked.errors };
  }
  const meshObject = findMeshObject(
    useDocumentStore.getState().document,
    checked.result.meshObjectId,
  );
  if (!meshObject) {
    return { ok: false, canceled: false, errors: ['结果对应的网格对象不存在'] };
  }
  const projectName = safeFileName(useDocumentStore.getState().document.name);
  return exportTextFile(
    buildDisplacementCsv(meshObject.mesh, checked.result),
    `${projectName}-位移.csv`,
  );
}

/** 导出节点 von Mises 应力 CSV（MPa）；无应力结果时给出明确错误。 */
export async function exportStressCsv(): Promise<ExportOutcome> {
  const checked = requireValidResult();
  if ('errors' in checked) {
    return { ok: false, canceled: false, errors: checked.errors };
  }
  const meshObject = findMeshObject(
    useDocumentStore.getState().document,
    checked.result.meshObjectId,
  );
  if (!meshObject) {
    return { ok: false, canceled: false, errors: ['结果对应的网格对象不存在'] };
  }
  const csv = buildStressCsv(meshObject.mesh, checked.result);
  if (!csv) {
    return {
      ok: false,
      canceled: false,
      errors: ['本次求解没有应力结果，无法导出应力 CSV'],
    };
  }
  const projectName = safeFileName(useDocumentStore.getState().document.name);
  return exportTextFile(csv, `${projectName}-应力.csv`);
}

/** 生成并导出 Markdown 分析报告。 */
export async function exportAnalysisReport(): Promise<ExportOutcome> {
  const checked = requireValidResult();
  if ('errors' in checked) {
    return { ok: false, canceled: false, errors: checked.errors };
  }
  const document = useDocumentStore.getState().document;
  const result = checked.result;
  const meshObject = findMeshObject(document, result.meshObjectId);
  const caseDefinition = document.simulation?.cases.find((item) => item.id === result.caseId);
  if (!meshObject || !caseDefinition) {
    return { ok: false, canceled: false, errors: ['结果对应的工况或网格对象不存在'] };
  }

  const sourceObject = document.objects.find(
    (object) => object.id === meshObject.mesh.sourceObjectId,
  );
  const material = sourceObject?.materialId
    ? (materialService.get(sourceObject.materialId) ?? null)
    : null;

  const report = buildAnalysisReport({
    projectName: document.name,
    mesh: meshObject.mesh,
    simulation: caseDefinition,
    material: material
      ? {
          name: material.name,
          elasticModulus: material.properties.elasticModulus,
          poissonRatio: material.properties.poissonRatio,
          density: material.properties.density,
          source: material.source,
        }
      : null,
    result,
    solverVersion: result.solverVersion,
  });

  const projectName = safeFileName(document.name);
  return exportTextFile(report, `${projectName}-分析报告.md`);
}

/** 当前结果是否可导出（有效且引用完整，供界面判断按钮可用性）。 */
export function hasExportableResult(): boolean {
  const { result } = useResultStore.getState();
  if (!result) {
    return false;
  }
  return getResultStatus(result).status === 'valid';
}

/** 清空结果状态（新建工程时调用），同时清除云图覆盖层。 */
export function resetResults(): void {
  clearResultOverlay();
  useResultStore.getState().clearResult();
}

/** 供测试注入：获取当前覆盖层对象 ID。 */
export function getActiveOverlayObjectId(): string | null {
  return activeOverlayObjectId;
}

/** 供测试注入：覆盖层几何类型与渲染层一致。 */
export type ResultOverlayGeometry = BufferGeometry;
