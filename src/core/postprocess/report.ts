/**
 * 分析报告生成（核心领域层，阶段 11）。
 *
 * 把真实求解结果整理为 Markdown 报告：求解器版本、网格信息、材料、
 * 边界条件与载荷、结果摘要与警告全部来自传入数据，不虚构任何数值。
 * 本模块只生成文本，不接触文件系统；材料信息以快照传入，
 * 避免核心层依赖材料服务。
 */

import type { MeshData, SimulationCase } from '../simulation/types';
import { describeBoundaryCondition, describeLoad } from '../simulation/caseEditor';
import type { SimulationResult } from '../simulation/resultModel';

/** 报告用的材料快照（单位与材料库一致：MPa、无量纲、g/cm³）。 */
export interface ReportMaterial {
  name: string;
  elasticModulus?: number;
  poissonRatio?: number;
  density?: number;
  source?: string;
}

export interface AnalysisReportInput {
  projectName: string;
  mesh: MeshData;
  simulation: SimulationCase;
  material: ReportMaterial | null;
  result: SimulationResult;
  /** CalculiX 版本（例如 "2.22"），未知时为 null。 */
  solverVersion: string | null;
  /** 报告生成时间（ISO），缺省取当前时间。 */
  generatedAt?: string;
}

/** 格式化数字：最多 6 位有效小数，去掉尾随零。 */
function fmt(value: number | undefined, digits = 6): string {
  if (value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const fixed = value.toFixed(digits);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

function formatIso(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('zh-CN');
}

/**
 * 生成 Markdown 分析报告。
 */
export function buildAnalysisReport(input: AnalysisReportInput): string {
  const { projectName, mesh, simulation, material, result } = input;
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const solverText = input.solverVersion
    ? `CalculiX ${input.solverVersion}`
    : 'CalculiX（版本未知）';

  const lines: string[] = [
    `# EasyModel 3D 线弹性静力学分析报告`,
    '',
    `- 工程：${projectName}`,
    `- 分析工况：${simulation.name}`,
    `- 求解器：${solverText}（真实求解，非模拟数据）`,
    `- 求解时间：${formatIso(result.solvedAt)}`,
    `- 报告生成时间：${formatIso(generatedAt)}`,
    `- 单位系统：长度 mm，力 N，应力 / 弹性模量 MPa`,
    '',
    '## 模型与网格',
    '',
    `- 来源对象 ID：${mesh.sourceObjectId}`,
    `- 节点数：${mesh.nodeCount}`,
    `- 四面体单元（Tet4）：${mesh.tetCount}`,
    `- 目标单元尺寸：${fmt(mesh.settings.elementSize)} mm`,
    `- 网格生成器：${mesh.generator}`,
    `- 网格化体积（近似）：${fmt(mesh.quality.meshVolume, 3)} mm³`,
    `- 翻转单元数：${mesh.quality.negativeVolumeCount}`,
    `- 长宽比范围：${fmt(mesh.quality.minAspectRatio, 2)} ~ ${fmt(mesh.quality.maxAspectRatio, 2)}`,
    '',
    '## 材料属性',
    '',
  ];

  if (material) {
    lines.push(
      `- 名称：${material.name}`,
      `- 弹性模量 E：${fmt(material.elasticModulus)} MPa`,
      `- 泊松比 ν：${fmt(material.poissonRatio)}`,
      `- 密度：${material.density !== undefined ? `${fmt(material.density)} g/cm³` : '未提供'}`,
      material.source ? `- 数据来源：${material.source}` : '- 数据来源：未标注',
    );
  } else {
    lines.push('- 未分配材料（结果可能不可信，请为源对象指定材料后重新求解）');
  }

  lines.push('', '## 边界条件与载荷', '');
  if (simulation.boundaryConditions.length === 0 && simulation.loads.length === 0) {
    lines.push('-（无）');
  }
  for (const condition of simulation.boundaryConditions) {
    lines.push(`- 约束：${describeBoundaryCondition(condition)}`);
  }
  for (const load of simulation.loads) {
    lines.push(`- 载荷：${describeLoad(load)}`);
  }

  lines.push(
    '',
    '## 结果摘要',
    '',
    `- 最大合位移：${fmt(result.maxDisplacement.value)} mm（节点 ${result.maxDisplacement.nodeIndex + 1}）`,
  );
  if (result.maxVonMises && result.minVonMises) {
    lines.push(
      `- 最大 von Mises 应力：${fmt(result.maxVonMises.value)} MPa（节点 ${result.maxVonMises.nodeIndex + 1}）`,
      `- 最小 von Mises 应力：${fmt(result.minVonMises.value)} MPa（节点 ${result.minVonMises.nodeIndex + 1}）`,
    );
  } else {
    lines.push('- 应力结果：本次求解未返回可用的应力数据');
  }

  if (result.warnings.length > 0) {
    lines.push('', '## 求解与解析警告', '');
    for (const warning of result.warnings) {
      lines.push(`- ${warning}`);
    }
  }

  lines.push(
    '',
    '## 适用范围说明',
    '',
    '本软件定位为教学与学习用途；结果基于线弹性四面体单元（Tet4）网格，',
    '未经网格收敛性验证前不应作为实际工程安全评估依据。',
    '',
  );

  return lines.join('\n');
}
