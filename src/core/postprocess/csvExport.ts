/**
 * 分析结果的 CSV 导出（核心领域层，阶段 11）。
 *
 * 生成真实的节点级数据文本：位移表与 von Mises 应力表。
 * 节点号与 CalculiX 一致使用 1 基编号；坐标与数值单位在表头明确标注，
 * 不做任何隐式换算。本模块只生成文本，不接触文件系统。
 */

import type { MeshData } from '../simulation/types';
import type { SimulationResult } from '../simulation/resultModel';

/** 数值格式化：最多保留 6 位小数，去掉无意义的尾随零。 */
function formatNumber(value: number): string {
  if (!Number.isFinite(value)) {
    return '';
  }
  const fixed = value.toFixed(6);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

/** 组装 CSV：表头 + 数据行，使用 CRLF 提升与 Excel 的兼容性。 */
function buildCsv(header: string[], rows: string[][]): string {
  const escape = (cell: string): string =>
    cell.includes(',') || cell.includes('"') || cell.includes('\n')
      ? `"${cell.replace(/"/g, '""')}"`
      : cell;
  const lines = [header.map(escape).join(','), ...rows.map((row) => row.map(escape).join(','))];
  return lines.join('\r\n') + '\r\n';
}

/**
 * 生成节点位移 CSV（mm）。
 *
 * 列：节点号(1基)、X、Y、Z、UX、UY、UZ、位移量值。
 */
export function buildDisplacementCsv(mesh: MeshData, result: SimulationResult): string {
  const header = [
    '节点号',
    'X (mm)',
    'Y (mm)',
    'Z (mm)',
    'UX (mm)',
    'UY (mm)',
    'UZ (mm)',
    '位移量值 (mm)',
  ];
  const rows: string[][] = [];
  for (let index = 0; index < mesh.nodeCount; index += 1) {
    rows.push([
      String(index + 1),
      formatNumber(mesh.nodes[index * 3]),
      formatNumber(mesh.nodes[index * 3 + 1]),
      formatNumber(mesh.nodes[index * 3 + 2]),
      formatNumber(result.displacement[index * 3]),
      formatNumber(result.displacement[index * 3 + 1]),
      formatNumber(result.displacement[index * 3 + 2]),
      formatNumber(result.displacementMagnitude[index]),
    ]);
  }
  return buildCsv(header, rows);
}

/**
 * 生成节点 von Mises 应力 CSV（MPa）。
 *
 * 结果没有应力数据时返回 null，由调用方给出明确提示。
 */
export function buildStressCsv(
  mesh: MeshData,
  result: SimulationResult,
): string | null {
  if (!result.vonMises) {
    return null;
  }
  const header = ['节点号', 'X (mm)', 'Y (mm)', 'Z (mm)', 'von Mises (MPa)'];
  const rows: string[][] = [];
  for (let index = 0; index < mesh.nodeCount; index += 1) {
    rows.push([
      String(index + 1),
      formatNumber(mesh.nodes[index * 3]),
      formatNumber(mesh.nodes[index * 3 + 1]),
      formatNumber(mesh.nodes[index * 3 + 2]),
      formatNumber(result.vonMises[index]),
    ]);
  }
  return buildCsv(header, rows);
}
