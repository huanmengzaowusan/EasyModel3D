/**
 * Gmsh MSH 2.2（ASCII）解析器（核心领域层，阶段 9）。
 *
 * 输入是 gmsh CLI 产出的 .msh 文本，输出与 Three.js / 业务服务无关的
 * 纯数据结构。解析失败必须返回可识别错误，不允许静默丢弃内容。
 *
 * MSH 2.2 结构（ASCII）：
 *   $MeshFormat
 *   2.2 0 8
 *   $EndMeshFormat
 *   $Nodes
 *   <节点数>
 *   <节点号> <x> <y> <z>      × 节点数
 *   $EndNodes
 *   $Elements
 *   <单元数>
 *   <单元号> <单元类型> <tag 数> <tag...> <节点...>   × 单元数
 *   $EndElements
 *
 * 单元类型 2 = 3 节点三角形，4 = 4 节点四面体；其余类型跳过并计数上报。
 * tags[0] 是物理组 tag，tags[1] 是几何实体 tag；未定义物理组时两者相同，
 * 面组划分一律以几何实体 tag（tags[1]）为准。
 */

import type { MeshSurfaceGroup } from './types';

/** 单个表面三角形及其所属几何面实体。 */
export interface ParsedTriangle {
  entityTag: number;
  nodeIndices: [number, number, number];
}

/** MSH 2.2 解析结果（节点索引已压缩为从 0 连续编号）。 */
export interface ParsedMesh22 {
  /** 节点坐标，x,y,z 交错；下标即节点索引。 */
  positions: number[];
  nodeCount: number;
  /** 四面体节点索引，每 4 个一个单元。 */
  tets: number[];
  tetCount: number;
  /** 表面三角形（含所属实体 tag）。 */
  triangles: ParsedTriangle[];
  /** 被跳过的元素数量（非三角形 / 四面体）。 */
  skippedElements: number;
  /** 被跳过的元素类型列表（去重）。 */
  skippedElementTypes: number[];
}

export type MshParseResult = { ok: true; value: ParsedMesh22 } | { ok: false; errors: string[] };

/** 按实体 tag 分组的表面数据，可直接填充 MeshData 字段。 */
export interface GroupedSurface {
  /** 表面三角形顶点索引，每 3 个一个三角形。 */
  surfaceTriangles: number[];
  surfaceTriangleCount: number;
  surfaceGroups: MeshSurfaceGroup[];
}

function tokenize(line: string): string[] {
  return line
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

function parseNumber(token: string): number {
  return Number(token);
}

/**
 * 解析 MSH 2.2 ASCII 文本。
 *
 * 兼容 CRLF 与多余空白；格式错误（版本不符、计数不一致、节点引用缺失等）
 * 返回明确错误列表。
 */
export function parseMsh22(text: string): MshParseResult {
  const errors: string[] = [];
  const lines = text.split(/\r\n|\r|\n/);
  let cursor = 0;

  const positions: number[] = [];
  const tagToIndex = new Map<number, number>();
  const tets: number[] = [];
  const triangles: ParsedTriangle[] = [];
  const skippedTypes = new Set<number>();
  let skippedElements = 0;

  let sawMeshFormat = false;
  let sawNodes = false;
  let sawElements = false;

  while (cursor < lines.length) {
    const line = lines[cursor].trim();
    cursor += 1;
    if (line.length === 0 || line.startsWith('//') || line.startsWith('#')) {
      continue;
    }
    if (!line.startsWith('$')) {
      // 节外的游离内容：忽略注释性文本，其余视为结构问题。
      if (errors.length < 20) {
        // 不把游离行当错误，gmsh 文件可能包含注释；仅忽略。
      }
      continue;
    }

    const section = line.slice(1);
    if (section === 'MeshFormat') {
      const header = cursor < lines.length ? lines[cursor].trim() : '';
      cursor += 1;
      const tokens = tokenize(header);
      if (tokens.length < 2 || tokens[0] !== '2.2' || tokens[1] !== '0') {
        errors.push(
          `$MeshFormat 必须是「2.2 0 8」（ASCII），当前为「${header || '(缺失)'}」。` +
            '请在生成网格时使用 MSH 2.2 ASCII 格式',
        );
      }
      sawMeshFormat = true;
      // 跳过到 $EndMeshFormat。
      while (cursor < lines.length && lines[cursor].trim() !== '$EndMeshFormat') {
        cursor += 1;
      }
      cursor += 1;
      continue;
    }

    if (section === 'Nodes') {
      const header = cursor < lines.length ? lines[cursor].trim() : '';
      cursor += 1;
      const declared = Number(tokenize(header)[0]);
      if (!Number.isInteger(declared) || declared < 0) {
        errors.push(`$Nodes 计数无效：「${header || '(缺失)'}」`);
        continue;
      }
      for (let index = 0; index < declared && cursor < lines.length; index += 1) {
        const tokens = tokenize(lines[cursor]);
        // 提前遇到下一个节说明数据行数不足，交给计数校验统一报错。
        if (tokens[0]?.startsWith('$')) {
          break;
        }
        cursor += 1;
        if (tokens.length < 4) {
          errors.push(`节点行格式无效（第 ${index + 1} 个）：「${lines[cursor - 1]}」`);
          continue;
        }
        const tag = parseNumber(tokens[0]);
        const x = parseNumber(tokens[1]);
        const y = parseNumber(tokens[2]);
        const z = parseNumber(tokens[3]);
        if (![tag, x, y, z].every((value) => Number.isFinite(value))) {
          errors.push(`节点行包含非数字字段：「${tokens.join(' ')}」`);
          continue;
        }
        if (tagToIndex.has(tag)) {
          errors.push(`节点编号重复：${tag}`);
          continue;
        }
        const nodeIndex = positions.length / 3;
        tagToIndex.set(tag, nodeIndex);
        positions.push(x, y, z);
      }
      if (positions.length / 3 !== declared) {
        errors.push(`$Nodes 声明 ${declared} 个节点，实际读到 ${positions.length / 3} 个`);
      }
      sawNodes = true;
      while (cursor < lines.length && lines[cursor].trim() !== '$EndNodes') {
        cursor += 1;
      }
      cursor += 1;
      continue;
    }

    if (section === 'Elements') {
      const header = cursor < lines.length ? lines[cursor].trim() : '';
      cursor += 1;
      const declared = Number(tokenize(header)[0]);
      if (!Number.isInteger(declared) || declared < 0) {
        errors.push(`$Elements 计数无效：「${header || '(缺失)'}」`);
        continue;
      }
      let elementLines = 0;
      for (let index = 0; index < declared && cursor < lines.length; index += 1) {
        const raw = lines[cursor];
        // 提前遇到下一个节说明数据行数不足，交给计数校验统一报错。
        if (raw.trim().startsWith('$')) {
          break;
        }
        cursor += 1;
        const tokens = tokenize(raw);
        elementLines += 1;
        if (tokens.length < 3) {
          errors.push(`单元行格式无效（第 ${index + 1} 个）：「${raw.trim()}」`);
          continue;
        }
        const elementType = Number(tokens[1]);
        const numTags = Number(tokens[2]);
        if (
          !Number.isFinite(elementType) ||
          !Number.isInteger(numTags) ||
          numTags < 0 ||
          tokens.length < 3 + numTags
        ) {
          errors.push(`单元行 tag 结构无效：「${raw.trim()}」`);
          continue;
        }
        const nodeTagsStart = 3 + numTags;
        const nodeTokens = tokens.slice(nodeTagsStart);
        const entityTag = numTags >= 2 ? Number(tokens[4]) : numTags === 1 ? Number(tokens[3]) : 0;

        if (elementType === 2) {
          // 3 节点三角形。
          if (nodeTokens.length !== 3) {
            errors.push(`三角形单元节点数应为 3：「${raw.trim()}」`);
            continue;
          }
          const nodeIndices: number[] = [];
          let valid = true;
          for (const nodeToken of nodeTokens) {
            const tag = Number(nodeToken);
            const mapped = tagToIndex.get(tag);
            if (mapped === undefined) {
              errors.push(`单元引用了未定义的节点：${tag}`);
              valid = false;
              break;
            }
            nodeIndices.push(mapped);
          }
          if (valid) {
            triangles.push({
              entityTag: Number.isFinite(entityTag) ? entityTag : 0,
              nodeIndices: [nodeIndices[0], nodeIndices[1], nodeIndices[2]],
            });
          }
          continue;
        }

        if (elementType === 4) {
          // 4 节点四面体。
          if (nodeTokens.length !== 4) {
            errors.push(`四面体单元节点数应为 4：「${raw.trim()}」`);
            continue;
          }
          let valid = true;
          for (const nodeToken of nodeTokens) {
            const tag = Number(nodeToken);
            if (!tagToIndex.has(tag)) {
              errors.push(`单元引用了未定义的节点：${tag}`);
              valid = false;
              break;
            }
          }
          if (valid) {
            for (const nodeToken of nodeTokens) {
              tets.push(tagToIndex.get(Number(nodeToken)) as number);
            }
          }
          continue;
        }

        // 其余类型（线、点、六面体、二次单元等）跳过并计数上报。
        skippedElements += 1;
        skippedTypes.add(elementType);
      }
      if (elementLines !== declared) {
        errors.push(`$Elements 声明 ${declared} 个单元，实际读到 ${elementLines} 行`);
      }
      sawElements = true;
      while (cursor < lines.length && lines[cursor].trim() !== '$EndElements') {
        cursor += 1;
      }
      cursor += 1;
      continue;
    }

    // 其他节（$Periodic、$Comments、$PhysicalNames 等）整体跳过。
    const endMarker = `$End${section}`;
    while (cursor < lines.length && lines[cursor].trim() !== endMarker) {
      cursor += 1;
    }
    cursor += 1;
  }

  if (!sawMeshFormat) {
    errors.push('缺少 $MeshFormat 节，文件可能不是 MSH 格式');
  }
  if (!sawNodes) {
    errors.push('缺少 $Nodes 节');
  }
  if (!sawElements) {
    errors.push('缺少 $Elements 节');
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  if (tets.length === 0) {
    errors.push('文件中没有四面体单元（Tet4），无法用于有限元前处理');
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      positions,
      nodeCount: positions.length / 3,
      tets,
      tetCount: tets.length / 4,
      triangles,
      skippedElements,
      skippedElementTypes: [...skippedTypes].sort((a, b) => a - b),
    },
  };
}

/**
 * 把解析出的三角形按几何面实体 tag 分组。
 *
 * 返回的 `surfaceTriangles` 是三角形顶点索引的扁平数组，
 * 面组中的 `triangleIndices` 指向三角形序号（第 i 个三角形占 3 个索引）。
 */
export function groupTrianglesByEntity(triangles: ParsedTriangle[]): GroupedSurface {
  const surfaceTriangles: number[] = [];
  const byTag = new Map<number, number[]>();
  triangles.forEach((triangle, index) => {
    surfaceTriangles.push(
      triangle.nodeIndices[0],
      triangle.nodeIndices[1],
      triangle.nodeIndices[2],
    );
    const bucket = byTag.get(triangle.entityTag);
    if (bucket) {
      bucket.push(index);
    } else {
      byTag.set(triangle.entityTag, [index]);
    }
  });
  const surfaceGroups: MeshSurfaceGroup[] = [...byTag.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([entityTag, triangleIndices]) => ({ entityTag, triangleIndices }));
  return {
    surfaceTriangles,
    surfaceTriangleCount: triangles.length,
    surfaceGroups,
  };
}
