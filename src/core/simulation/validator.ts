/**
 * 分析工况就绪性校验（核心领域层，阶段 9）。
 *
 * 校验是纯函数：输入是「已解析好的引用」（网格对象、源对象、材料状态），
 * 输出问题清单与是否就绪。就绪性检查面向阶段 10 求解：
 * 致命问题必须全部解决才允许求解，警告不阻断。
 *
 * 规则要点：
 * - 不支持的边界条件 / 载荷类型必须报错，不允许静默忽略；
 * - 引用了不存在的面组必须报错；
 * - 材料缺失、网格过期、负体积单元都是致命问题。
 */

import type { ModelObject, MeshModelObject } from '../types/document';
import type { SimulationCase } from './types';
import { isKnownBoundaryConditionKind, isKnownLoadKind } from './types';

/** 校验问题。 */
export interface SimulationIssue {
  severity: 'error' | 'warning';
  message: string;
}

export interface SimulationValidationInput {
  /** 工程中的分析工况；null 表示尚未创建。 */
  simulation: SimulationCase | null;
  /** 按 simulation.meshObjectId 解析出的网格对象。 */
  meshObject: MeshModelObject | null;
  /** 按 mesh.sourceObjectId 解析出的源对象。 */
  sourceObject: ModelObject | null;
  /** 源对象当前签名；null 表示无法计算。 */
  sourceSignature: string | null;
  /** 材料是否可解析（快照或内置库中存在）。 */
  materialExists: boolean;
  /** 材料是否带密度（决定质量能否计算）。 */
  materialHasDensity: boolean;
}

export interface SimulationValidationResult {
  /** 是否已创建工况。 */
  created: boolean;
  /** 全部问题（错误在前）。 */
  issues: SimulationIssue[];
  /** 是否不存在致命问题（警告不影响就绪）。 */
  ready: boolean;
  errors: SimulationIssue[];
  warnings: SimulationIssue[];
}

/** 网格长宽比警告阈值。 */
export const ASPECT_RATIO_WARNING_THRESHOLD = 10;

/** 判断网格数据相对源对象签名是否过期。 */
export function isMeshStale(meshObject: MeshModelObject, sourceSignature: string | null): boolean {
  if (sourceSignature === null) {
    return true;
  }
  return meshObject.mesh.sourceSignature !== sourceSignature;
}

/** 校验分析工况就绪性。 */
export function validateSimulation(input: SimulationValidationInput): SimulationValidationResult {
  const errors: SimulationIssue[] = [];
  const warnings: SimulationIssue[] = [];
  const error = (message: string) => errors.push({ severity: 'error', message });
  const warn = (message: string) => warnings.push({ severity: 'warning', message });

  const { simulation } = input;
  if (!simulation) {
    return {
      created: false,
      issues: [{ severity: 'warning', message: '尚未创建分析工况' }],
      ready: false,
      errors,
      warnings,
    };
  }

  const meshObject = input.meshObject;
  if (!meshObject || meshObject.kind !== 'mesh') {
    error(`工况引用的网格对象不存在：${simulation.meshObjectId}`);
  } else {
    const mesh = meshObject.mesh;
    if (mesh.quality.negativeVolumeCount > 0) {
      error(`网格中存在 ${mesh.quality.negativeVolumeCount} 个负体积（翻转）单元，请重新生成网格`);
    }
    const groups = new Set(mesh.surfaceGroups.map((group) => group.entityTag));
    if (groups.size === 0) {
      warn('网格没有任何表面面组，无法施加边界条件与载荷');
    }
    if (input.sourceObject === null) {
      error(`网格来源对象「${mesh.sourceObjectId}」已被删除，请重新生成网格`);
    } else if (isMeshStale(meshObject, input.sourceSignature)) {
      error('源对象在网格生成后已被修改，网格已过期，请重新生成');
    }
  }

  // 边界条件检查。
  if (simulation.boundaryConditions.length === 0) {
    error('工况没有任何边界条件，至少需要一个固定约束');
  }
  for (const condition of simulation.boundaryConditions) {
    if (!isKnownBoundaryConditionKind(condition.kind)) {
      error(`不支持的边界条件类型「${String((condition as { kind?: unknown }).kind)}」`);
      continue;
    }
    if (condition.faceGroupEntityTags.length === 0) {
      error(`固定约束「${condition.id}」没有指定任何面组`);
      continue;
    }
    if (meshObject && meshObject.kind === 'mesh') {
      const groups = new Set(meshObject.mesh.surfaceGroups.map((group) => group.entityTag));
      const missing = condition.faceGroupEntityTags.filter((tag) => !groups.has(tag));
      if (missing.length > 0) {
        error(`固定约束引用的面组不存在：${missing.join(', ')}`);
      }
    }
  }

  // 载荷检查。
  if (simulation.loads.length === 0) {
    error('工况没有任何载荷，至少需要施加一个力或压力');
  }
  for (const load of simulation.loads) {
    if (!isKnownLoadKind(load.kind)) {
      error(`不支持的载荷类型「${String((load as { kind?: unknown }).kind)}」`);
      continue;
    }
    if (load.faceGroupEntityTags.length === 0) {
      error(`载荷「${load.id}」没有指定任何面组`);
      continue;
    }
    if (meshObject && meshObject.kind === 'mesh') {
      const groups = new Set(meshObject.mesh.surfaceGroups.map((group) => group.entityTag));
      const missing = load.faceGroupEntityTags.filter((tag) => !groups.has(tag));
      if (missing.length > 0) {
        error(`载荷引用的面组不存在：${missing.join(', ')}`);
      }
    }
    if (load.kind === 'force') {
      const magnitude = Math.hypot(...load.components);
      if (!(magnitude > 0)) {
        error('集中力的分量不能全为 0');
      }
    }
    if (load.kind === 'pressure' && !(load.value > 0)) {
      error('压力值必须大于 0（MPa，正值压入表面）');
    }
  }

  // 材料检查（取源对象的材料）。
  if (input.sourceObject && input.sourceObject.materialId === null) {
    error('网格来源对象未分配材料，无法进行结构分析');
  } else if (input.sourceObject && input.sourceObject.materialId !== null) {
    if (!input.materialExists) {
      error(`材料「${input.sourceObject.materialId}」在材料快照与内置库中都不存在`);
    } else if (!input.materialHasDensity) {
      warn('材料没有密度参数，无法计算模型质量');
    }
  }

  // 网格质量警告。
  if (meshObject && meshObject.kind === 'mesh') {
    const { maxAspectRatio, tetCount } = meshObject.mesh.quality;
    if (tetCount > 0 && maxAspectRatio > ASPECT_RATIO_WARNING_THRESHOLD) {
      warn(
        `网格最大长宽比 ${maxAspectRatio.toFixed(1)} 超过 ${ASPECT_RATIO_WARNING_THRESHOLD}，结果精度可能受影响`,
      );
    }
    if (tetCount > 0 && meshObject.mesh.quality.meshVolume <= 0) {
      error('网格化体积非正，网格数据异常，请重新生成网格');
    }
  }

  return {
    created: true,
    issues: [...errors, ...warnings],
    ready: errors.length === 0,
    errors,
    warnings,
  };
}
