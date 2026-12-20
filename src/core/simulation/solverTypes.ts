/**
 * 有限元静力学求解的数据契约（核心领域层，阶段 10）。
 *
 * 单位约定与阶段 9 一致，且必须与 CalculiX 输入卡片保持一致：
 * - 长度 mm、力 N、应力 / 弹性模量 MPa（= N/mm²）；
 * - CalculiX 质量密度单位 t/mm³，材料库使用 g/cm³，写入 .inp 前必须换算；
 * - 位移结果 mm，应力结果 MPa。
 *
 * 本模块只描述数据形状与单位换算，不含进程调用或 UI 依赖。
 */

import type { Vec3 } from '../types/document';

/** 求解用材料参数（从材料库或工程材料快照解析得到）。 */
export interface SolverMaterial {
  id: string;
  name: string;
  /** 弹性模量 E，MPa。必须大于 0。 */
  elasticModulus: number;
  /** 泊松比 ν，无量纲。线弹性稳定材料通常处于 (-1, 0.5)。 */
  poissonRatio: number;
  /** CalculiX 质量密度，t/mm³；静态分析不强制需要，缺省时不写 *DENSITY。 */
  densityTonsPerMm3?: number;
  /** 数据来源，随结果一起保存以便追溯。 */
  source?: string;
}

/** 单个载荷在网格节点上的实际作用统计。 */
export interface SolverLoadSummary {
  id: string;
  kind: 'force' | 'pressure';
  /** 实际施加到的节点数量。 */
  nodeCount: number;
  /** 换算后的合力向量（N），用于与用户输入的载荷核对。 */
  totalForce: Vec3;
}

/** 生成的求解器输入（.inp）及其可核对统计。 */
export interface SolverInputData {
  inpText: string;
  nodeCount: number;
  elementCount: number;
  fixedNodeCount: number;
  loadedNodeCount: number;
  loads: SolverLoadSummary[];
  materialId: string;
}

/** 输入生成结果：失败时返回明确错误列表，不允许静默丢失载荷或约束。 */
export type SolverInputResult =
  { ok: true; value: SolverInputData } | { ok: false; errors: string[] };

/** FRD 结果块中的一条记录。entityId 对位移是节点号，对应力通常是单元号。 */
export interface FieldRow {
  entityId: number;
  values: number[];
}

/** FRD 的一个结果块（例如 DISP / STRESS）。 */
export interface FieldBlock {
  name: string;
  components: string[];
  rows: FieldRow[];
}

/** 某个场量的极值及其所在实体。 */
export interface ResultExtreme {
  entityId: number;
  value: number;
  components?: number[];
}

/** 从真实求解器结果文件解析出的摘要。 */
export interface ParsedSolverResult {
  /** 结果步数（线性静力学通常为 1）。 */
  stepCount: number;
  displacement: FieldBlock;
  stress?: FieldBlock;
  /** 位移量值的最大值（mm）。 */
  maxDisplacementMagnitude: ResultExtreme;
  /** von Mises 应力极值（MPa），荷载线性弹性结果的核心校核量。 */
  maxVonMises?: ResultExtreme;
  minVonMises?: ResultExtreme;
  /** 解析过程中的非致命提示。 */
  warnings: string[];
}

/** FRD 解析结果。 */
export type FrdParseResult =
  { ok: true; value: ParsedSolverResult } | { ok: false; errors: string[] };

/** 主进程求解请求：只接收已生成的输入文本，不信任渲染进程的文件路径。 */
export interface SolveRequest {
  /** 合法的任务名（仅字母、数字、下划线、连字符），用作求解器文件名。 */
  jobName: string;
  /** .inp 完整文本。 */
  inpText: string;
  /** 超时（毫秒），默认 300000。 */
  timeoutMs?: number;
  /** 显式指定的 ccx 可执行文件路径，可选。 */
  ccxPath?: string;
  /** 调试用：保留临时目录（含输入、日志与结果文件）并在结果中返回路径。 */
  keepFiles?: boolean;
}

/** 主进程求解结果：返回真实求解器原始输出文本，由核心层再解析。 */
export interface SolveResult {
  ok: boolean;
  /** CalculiX 版本号（例如 2.22）。 */
  solverVersion?: string;
  /** stdout + stderr 合并日志。 */
  log?: string;
  /** job.dat 文本（如果存在）。 */
  datText?: string;
  /** job.frd 文本（如果存在）。 */
  frdText?: string;
  /** keepFiles 时的工作目录，便于复现。 */
  workDir?: string;
  error?: string;
}

/** 材料库密度 g/cm³ → CalculiX 密度 t/mm³。 */
export function toCalculixDensity(densityGCm3: number): number {
  return densityGCm3 * 1e-9;
}

/** 生成安全的求解器任务名；非法字符一律拒绝，避免路径注入。 */
export function isValidJobName(name: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(name);
}
