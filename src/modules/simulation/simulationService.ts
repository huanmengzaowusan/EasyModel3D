/**
 * 静力学求解应用服务（阶段 10）。
 *
 * 界面与验证脚本只通过本服务触发求解：
 *   工程文档 → 就绪性校验 → .inp 输入 → 受控 IPC → 真实 CalculiX → FRD 解析 → 结果摘要
 *
 * 本服务不模拟任何结果：求解器缺失、退出码异常或结果文件损坏一律返回错误。
 */

import { computeObjectSignature } from '../../core/cad/signature';
import { getSimulationBridge } from '../../core/ipc/bridge';
import {
  toCalculixDensity,
  type SolverInputData,
  type SolverMaterial,
} from '../../core/simulation/solverTypes';
import { buildSolverInput } from '../../core/simulation/inpWriter';
import { parseFrd } from '../../core/simulation/frdParser';
import { createEmptySimulationState, resolveActiveCase } from '../../core/simulation/caseEditor';
import {
  validateSimulation,
  type SimulationValidationResult,
} from '../../core/simulation/validator';
import { createId, isMeshObject, type ProjectDocument } from '../../core/types/document';
import type { ParsedSolverResult } from '../../core/simulation/solverTypes';
import { useDocumentStore } from '../../stores/documentStore';
import { materialService } from '../materials/materialService';
import { logAppError, type AppErrorCode } from '../../core/errors/appError';

/** 一次求解的完整结果。 */
export interface SolveCaseResult {
  ok: boolean;
  /** 失败归类（1.0.1 错误处理规范），成功时不存在。 */
  errorCode?: AppErrorCode;
  errors: string[];
  warnings: string[];
  input?: SolverInputData;
  result?: ParsedSolverResult;
  log?: string;
  solverVersion?: string;
  /** 本次求解针对的工况 ID（成功时存在）。 */
  caseId?: string;
}

/** 从文档解析指定工况（缺省为激活工况）。 */
export function resolveCaseForSolve(
  document: ProjectDocument,
  caseId?: string,
): { simulation: ReturnType<typeof resolveActiveCase> } {
  const simState = document.simulation ?? createEmptySimulationState();
  return {
    simulation: caseId
      ? (simState.cases.find((item) => item.id === caseId) ?? null)
      : resolveActiveCase(simState),
  };
}

/** 从文档与材料解析就绪性（供界面显示，也可由求解流程复用）。 */
export function validateCase(
  document: ProjectDocument,
  caseId?: string,
): SimulationValidationResult {
  const simulation = resolveCaseForSolve(document, caseId).simulation;
  const meshObject = simulation
    ? (document.objects.find((object) => object.id === simulation.meshObjectId) ?? null)
    : null;
  const mesh = meshObject !== null && isMeshObject(meshObject) ? meshObject : null;
  const sourceObject = mesh
    ? (document.objects.find((object) => object.id === mesh.mesh.sourceObjectId) ?? null)
    : null;
  const sourceSignature = sourceObject
    ? computeObjectSignature(sourceObject, document.objects)
    : null;
  const material = sourceObject?.materialId ? materialService.get(sourceObject.materialId) : null;

  return validateSimulation({
    simulation,
    meshObject: mesh,
    sourceObject,
    sourceSignature,
    materialExists: material !== null,
    materialHasDensity:
      material !== null &&
      Number.isFinite(material.properties.density) &&
      material.properties.density > 0,
  });
}

/** 把材料库条目转换为求解器材料参数。 */
function toSolverMaterial(materialId: string): SolverMaterial | null {
  const material = materialService.get(materialId);
  if (!material) {
    return null;
  }
  const { elasticModulus, poissonRatio, density } = material.properties;
  if (elasticModulus === undefined || poissonRatio === undefined) {
    return null;
  }
  return {
    id: material.id,
    name: material.name,
    elasticModulus,
    poissonRatio,
    ...(Number.isFinite(density) && density > 0
      ? { densityTonsPerMm3: toCalculixDensity(density) }
      : {}),
    source: material.source,
  };
}

/** 对指定文档执行一次真实静力学求解；caseId 缺省时求解激活工况。 */
export async function solveCase(
  document: ProjectDocument,
  caseId?: string,
): Promise<SolveCaseResult> {
  const simulation = resolveCaseForSolve(document, caseId).simulation;
  if (!simulation) {
    return { ok: false, errorCode: 'VALIDATION_ERROR', errors: ['尚未创建分析工况'], warnings: [] };
  }
  const meshObject = document.objects.find((object) => object.id === simulation.meshObjectId);
  if (!meshObject || !isMeshObject(meshObject)) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: [`工况引用的网格对象不存在：${simulation.meshObjectId}`],
      warnings: [],
    };
  }
  const sourceObject = document.objects.find(
    (object) => object.id === meshObject.mesh.sourceObjectId,
  );
  if (!sourceObject) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: ['网格来源对象已被删除，请重新生成网格'],
      warnings: [],
    };
  }

  const validation = validateCase(document, simulation.id);
  if (!validation.ready) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: validation.errors.map((issue) => issue.message),
      warnings: validation.warnings.map((issue) => issue.message),
    };
  }

  const material =
    sourceObject.materialId !== null ? toSolverMaterial(sourceObject.materialId) : null;
  if (!material) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: ['材料缺少弹性模量或泊松比，无法进行静力学分析'],
      warnings: validation.warnings.map((issue) => issue.message),
    };
  }

  const inputResult = buildSolverInput({
    mesh: meshObject.mesh,
    simulation,
    material,
  });
  if (!inputResult.ok) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: inputResult.errors,
      warnings: validation.warnings.map((issue) => issue.message),
    };
  }

  const bridge = getSimulationBridge();
  if (!bridge) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: ['当前环境没有桌面桥接，无法调用 CalculiX（请在 Electron 桌面端运行）'],
      warnings: [],
    };
  }

  const jobId = createId('solve');
  const jobName = `em3d_${jobId.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const response = await bridge.solve({
    jobId,
    jobName,
    inpText: inputResult.value.inpText,
  });
  if (!response.ok) {
    const errorCode: AppErrorCode = response.errorCode ?? 'SOLVER_FAILED';
    logAppError('simulation.solve', new Error(response.error ?? 'CalculiX 求解失败'), {
      code: errorCode,
      jobId,
    });
    return {
      ok: false,
      errorCode,
      errors: [response.error ?? 'CalculiX 求解失败'],
      warnings: [],
      log: response.log,
    };
  }
  if (response.frdText === undefined) {
    logAppError('simulation.solve', new Error('CalculiX 没有返回 job.frd 结果文件'), {
      code: 'RESULT_PARSE_FAILED',
      jobId,
    });
    return {
      ok: false,
      errorCode: 'RESULT_PARSE_FAILED',
      errors: ['CalculiX 没有返回 job.frd 结果文件'],
      warnings: [],
      log: response.log,
    };
  }

  const parsed = parseFrd(response.frdText, meshObject.mesh.nodeCount);
  if (!parsed.ok) {
    logAppError('simulation.solve', new Error(parsed.errors.join('；')), {
      code: 'RESULT_PARSE_FAILED',
      jobId,
    });
    return {
      ok: false,
      errorCode: 'RESULT_PARSE_FAILED',
      errors: parsed.errors,
      warnings: [],
      log: response.log,
      solverVersion: response.solverVersion,
      input: inputResult.value,
    };
  }

  return {
    ok: true,
    errors: [],
    warnings: [...validation.warnings.map((issue) => issue.message), ...parsed.value.warnings],
    input: inputResult.value,
    result: parsed.value,
    log: response.log,
    solverVersion: response.solverVersion,
    caseId: simulation.id,
  };
}

/** 检测 CalculiX 安装状态。 */
export async function checkSolver(): Promise<Em3dCalculixCheckResult> {
  const bridge = getSimulationBridge();
  if (!bridge) {
    return { ok: false, available: false, error: '当前环境没有桌面桥接' };
  }
  return bridge.checkCalculix();
}

/** 取消求解任务。 */
export async function cancelSolve(jobId: string): Promise<boolean> {
  const bridge = getSimulationBridge();
  return bridge ? bridge.cancelSolve(jobId) : false;
}

/** 对当前工程执行求解（界面调用入口）。 */
export function solveCurrentCase(): Promise<SolveCaseResult> {
  return solveCase(useDocumentStore.getState().document);
}
