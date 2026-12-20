/**
 * 分析结果应用服务（阶段 11）。
 *
 * 求解 → 结果建模 → 状态保存 → 视口云图 → 导出（CSV / 报告）的统一入口。
 * 界面与命令层只通过本服务访问结果能力；本服务不伪造任何结果，
 * 求解失败、结果与网格不一致时都给出明确错误。
 */

import type { BufferGeometry } from 'three';
import { buildSimulationResult, type SimulationResult } from '../../core/simulation/resultModel';
import {
  buildDisplacementCsv,
  buildStressCsv,
} from '../../core/postprocess/csvExport';
import { buildAnalysisReport } from '../../core/postprocess/report';
import { createResultSurfaceGeometry } from '../../engines/geometry/resultDisplayGeometry';
import { getSimulationBridge } from '../../core/ipc/bridge';
import { isMeshObject, type ProjectDocument } from '../../core/types/document';
import { solveCurrentCase, type SolveCaseResult } from './simulationService';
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
  result?: SimulationResult;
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
 * 无结果、云图被隐藏、网格对象缺失或场量数据缺失时清除覆盖层；
 * 场量与变形比例变化时重建几何（原始工程数据不受影响）。
 */
export function syncResultOverlay(): void {
  const { result, field, deformationScale, overlayVisible } = useResultStore.getState();
  if (!result || !overlayVisible) {
    clearResultOverlay();
    return;
  }
  const meshObject = findMeshObject(useDocumentStore.getState().document, result.meshObjectId);
  if (!meshObject || meshObject.mesh.sourceSignature !== result.meshSourceSignature) {
    clearResultOverlay();
    return;
  }
  const built = createResultSurfaceGeometry(meshObject.mesh, result, field, deformationScale);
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

/** 求解当前工程工况并把真实结果写入结果状态与视口。 */
export async function solveAndStore(): Promise<SolveOutcome> {
  const document = useDocumentStore.getState().document;
  const outcome: SolveCaseResult = await solveCurrentCase();
  if (!outcome.ok || !outcome.result) {
    useResultStore.getState().setLog(outcome.log ?? null);
    return {
      ok: false,
      errorCode: outcome.errorCode,
      errors: outcome.errors,
      warnings: outcome.warnings,
    };
  }

  const meshObject = document.simulation
    ? findMeshObject(document, document.simulation.meshObjectId)
    : null;
  if (!meshObject) {
    useResultStore.getState().setLog(outcome.log ?? null);
    return {
      ok: false,
      errors: ['结果对应的网格对象不存在，无法生成云图'],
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

  const result = built.value;
  useResultStore.getState().setResult(result, outcome.log ?? null);
  syncResultOverlay();
  const solverText = result.solverVersion ? `CalculiX ${result.solverVersion}` : 'CalculiX';
  return {
    ok: true,
    errors: [],
    warnings: outcome.warnings,
    result,
    message: `${solverText} 求解完成：最大合位移 ${result.maxDisplacement.value.toFixed(4)} mm`,
  };
}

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

/** 导出节点位移 CSV（mm）。 */
export async function exportDisplacementCsv(): Promise<ExportOutcome> {
  const { result } = useResultStore.getState();
  const meshObject = result
    ? findMeshObject(useDocumentStore.getState().document, result.meshObjectId)
    : null;
  if (!result || !meshObject) {
    return { ok: false, canceled: false, errors: ['当前没有可导出的求解结果'] };
  }
  const projectName = safeFileName(useDocumentStore.getState().document.name);
  return exportTextFile(
    buildDisplacementCsv(meshObject.mesh, result),
    `${projectName}-位移.csv`,
  );
}

/** 导出节点 von Mises 应力 CSV（MPa）；无应力结果时给出明确错误。 */
export async function exportStressCsv(): Promise<ExportOutcome> {
  const { result } = useResultStore.getState();
  const meshObject = result
    ? findMeshObject(useDocumentStore.getState().document, result.meshObjectId)
    : null;
  if (!result || !meshObject) {
    return { ok: false, canceled: false, errors: ['当前没有可导出的求解结果'] };
  }
  const csv = buildStressCsv(meshObject.mesh, result);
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
  const state = useResultStore.getState();
  const document = useDocumentStore.getState().document;
  const { result } = state;
  const meshObject = result ? findMeshObject(document, result.meshObjectId) : null;
  if (!result || !meshObject || !document.simulation) {
    return { ok: false, canceled: false, errors: ['当前没有可导出的求解结果'] };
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
    simulation: document.simulation,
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

/** 当前结果是否对应可用的网格（供界面判断导出与云图控制是否可用）。 */
export function hasExportableResult(): boolean {
  const { result } = useResultStore.getState();
  if (!result) {
    return false;
  }
  return (
    findMeshObject(useDocumentStore.getState().document, result.meshObjectId) !== null &&
    useDocumentStore.getState().document.simulation !== undefined
  );
}

/** 清空结果状态（新建 / 打开工程时调用），同时清除云图覆盖层。 */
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
