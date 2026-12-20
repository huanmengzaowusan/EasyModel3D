/**
 * CalculiX .frd 结果文件解析器（核心领域层，阶段 10）。
 *
 * FRD 为固定格式文本：
 *   -4 <NAME> ...        结果块开始
 *   -5 <COMPONENT> ...   分量定义
 *   -1 <id><values...>   节点/单元结果（-1 后为 10 字符 id 与 12 字符浮点）
 *   -3                   结果块结束
 *   9999                 文件结束
 *
 * 同时兼容以空格分隔的宽松格式，避免不同 CalculiX 版本的排版差异导致解析失败。
 * 本模块只解析真实求解器写出的文本，不生成、不模拟任何结果。
 */

import type {
  FieldBlock,
  FieldRow,
  FrdParseResult,
  ParsedSolverResult,
  ResultExtreme,
} from './solverTypes';

interface RawBlock {
  name: string;
  components: string[];
  rows: FieldRow[];
}

/**
 * 解析一行结果记录；先按固定列宽，再退回空白分隔。
 *
 * 注意：CalculiX 会在 DISP 块额外声明 ALL（位移量值）等派生分量，
 * 但数据行只包含前 N 个分量。因此按「至少读到 1 个有效数值」接受，
 * 缺失的尾部分量由调用方按分量名定位时作 0 处理。
 */
function parseDataLine(
  line: string,
  componentCount: number,
): { entityId: number; values: number[] } | null {
  const fixedId = line.slice(3, 13).trim();
  const fixedValues: number[] = [];
  for (let index = 0; index < Math.min(componentCount, 6); index += 1) {
    const token = line.slice(13 + index * 12, 13 + (index + 1) * 12).trim();
    const value = Number(token);
    if (token === '' || !Number.isFinite(value)) {
      break;
    }
    fixedValues.push(value);
  }
  if (/^\d+$/.test(fixedId) && fixedValues.length > 0) {
    return { entityId: Number(fixedId), values: fixedValues };
  }

  const tokens = line
    .slice(3)
    .trim()
    .split(/\s+/)
    .filter((token) => token !== '');
  if (tokens.length < 2 || !/^\d+$/.test(tokens[0])) {
    return null;
  }
  const values = tokens.slice(1, Math.min(componentCount, 6) + 1).map(Number);
  if (!values.every((value) => Number.isFinite(value))) {
    return null;
  }
  return { entityId: Number(tokens[0]), values };
}

/** 读取所有结果块；同一名称多次出现时保留最后一次（最终增量步）。 */
function readBlocks(text: string): {
  blocks: Map<string, FieldBlock>;
  stepCount: number;
  errors: string[];
} {
  const errors: string[] = [];
  const blocks = new Map<string, FieldBlock>();
  let current: RawBlock | null = null;
  let stepCount = 0;

  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (trimmed.startsWith('100C')) {
      stepCount += 1;
      continue;
    }
    if (line.startsWith(' -4')) {
      const name = line.slice(3).trim().split(/\s+/)[0]?.toUpperCase() ?? '';
      current = { name, components: [], rows: [] };
      continue;
    }
    if (line.startsWith(' -5')) {
      if (!current) {
        continue;
      }
      const component = line.slice(3).trim().split(/\s+/)[0]?.toUpperCase() ?? '';
      if (component !== '') {
        current.components.push(component);
      }
      continue;
    }
    if (line.startsWith(' -1')) {
      if (!current) {
        continue;
      }
      const row = parseDataLine(line, current.components.length);
      if (!row) {
        errors.push(`无法解析 FRD 结果行：「${trimmed.slice(0, 80)}」`);
        continue;
      }
      current.rows.push(row);
      continue;
    }
    if (trimmed === '-3' && current) {
      blocks.set(current.name, {
        name: current.name,
        components: current.components,
        rows: current.rows,
      });
      current = null;
    }
  }

  return { blocks, stepCount, errors };
}

/** 按分量名定位列；找不到时返回 -1。 */
function columnOf(block: FieldBlock, name: string): number {
  return block.components.findIndex((component) => component === name);
}

/** STRESS 块各分量列号；-1 表示该分量缺失。 */
export interface StressColumns {
  xx: number;
  yy: number;
  zz: number;
  xy: number;
  xz: number;
  yz: number;
}

/** 按分量名定位 STRESS 块的各应力列。 */
export function getStressColumns(block: FieldBlock): StressColumns {
  return {
    xx: columnOf(block, 'SXX'),
    yy: columnOf(block, 'SYY'),
    zz: columnOf(block, 'SZZ'),
    xy: columnOf(block, 'SXY'),
    xz: columnOf(block, 'SXZ'),
    yz: columnOf(block, 'SYZ'),
  };
}

/** von Mises 等效应力（MPa）。缺失的剪应力分量按 0 处理。 */
export function computeVonMises(values: number[], columns: StressColumns): number {
  const { xx, yy, zz, xy, xz, yz } = columns;
  const sxx = xx >= 0 ? (values[xx] ?? 0) : 0;
  const syy = yy >= 0 ? (values[yy] ?? 0) : 0;
  const szz = zz >= 0 ? (values[zz] ?? 0) : 0;
  const sxy = xy >= 0 ? (values[xy] ?? 0) : 0;
  const sxz = xz >= 0 ? (values[xz] ?? 0) : 0;
  const syz = yz >= 0 ? (values[yz] ?? 0) : 0;
  return Math.sqrt(
    0.5 * ((sxx - syy) ** 2 + (syy - szz) ** 2 + (szz - sxx) ** 2) +
      3 * (sxy ** 2 + sxz ** 2 + syz ** 2),
  );
}

/** 解析真实 FRD 文本，提取位移与应力摘要。 */
export function parseFrd(text: string, expectedNodeCount?: number): FrdParseResult {
  const { blocks, stepCount, errors } = readBlocks(text);
  const displacement = blocks.get('DISP');
  if (!displacement) {
    return { ok: false, errors: ['求解结果缺少 DISP 位移块'] };
  }
  const d1 = columnOf(displacement, 'D1');
  const d2 = columnOf(displacement, 'D2');
  const d3 = columnOf(displacement, 'D3');
  if (d1 < 0 || d2 < 0 || d3 < 0) {
    return { ok: false, errors: ['DISP 位移块缺少 D1 / D2 / D3 分量'] };
  }
  if (displacement.rows.length === 0) {
    return { ok: false, errors: ['DISP 位移块没有任何节点数据'] };
  }
  if (expectedNodeCount !== undefined && displacement.rows.length !== expectedNodeCount) {
    errors.push(`位移节点数 ${displacement.rows.length} 与网格节点数 ${expectedNodeCount} 不一致`);
  }

  let maxDisplacementMagnitude: ResultExtreme = { entityId: -1, value: -1 };
  for (const row of displacement.rows) {
    const magnitude = Math.hypot(row.values[d1] ?? 0, row.values[d2] ?? 0, row.values[d3] ?? 0);
    if (magnitude > maxDisplacementMagnitude.value) {
      maxDisplacementMagnitude = {
        entityId: row.entityId,
        value: magnitude,
        components: row.values,
      };
    }
  }

  const stress = blocks.get('STRESS');
  const warnings: string[] = [];
  let maxVonMises: ResultExtreme | undefined;
  let minVonMises: ResultExtreme | undefined;
  if (!stress || stress.rows.length === 0) {
    warnings.push('求解结果中没有 STRESS 块，无法给出应力摘要');
  } else {
    const columns = getStressColumns(stress);
    if (columns.xx < 0 || columns.yy < 0 || columns.zz < 0) {
      warnings.push('STRESS 块缺少正应力分量，未计算 von Mises 应力');
    } else {
      if (columns.xy < 0 || columns.xz < 0 || columns.yz < 0) {
        warnings.push('STRESS 块缺少部分剪应力分量，von Mises 按缺失分量为 0 计算');
      }
      for (const row of stress.rows) {
        const value = computeVonMises(row.values, columns);
        if (maxVonMises === undefined || value > maxVonMises.value) {
          maxVonMises = { entityId: row.entityId, value, components: row.values };
        }
        if (minVonMises === undefined || value < minVonMises.value) {
          minVonMises = { entityId: row.entityId, value, components: row.values };
        }
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const value: ParsedSolverResult = {
    stepCount: Math.max(stepCount, 1),
    displacement,
    stress,
    maxDisplacementMagnitude,
    maxVonMises,
    minVonMises,
    warnings,
  };
  return { ok: true, value };
}
