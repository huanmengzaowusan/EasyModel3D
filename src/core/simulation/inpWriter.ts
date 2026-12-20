/**
 * SimulationCase + MeshData → CalculiX 线性静力学输入卡片（阶段 10）。
 *
 * 全部边界条件与载荷都转换为节点自由度：
 * - 固定约束：面组覆盖的节点写入 *NSET / *BOUNDARY（1~3 自由度全固定）；
 * - 集中力：合力按面组节点数均分，写入 *CLOAD；
 * - 压力：按面组三角形面积分配到节点，方向取表面内法向。
 *
 * 这样做不依赖 CalculiX 的单元面编号约定，且能对每个载荷核对合力总量。
 * 压力方向依据网格质心判定外法向，适用于凸体/梁类教学模型；
 * 对复杂凹形几何应改用面组法向的显式定义（本版本不支持并会在界面提示）。
 */

import type { Vec3 } from '../types/document';
import type { MeshData, SimulationCase } from './types';
import type { SolverInputResult, SolverLoadSummary, SolverMaterial } from './solverTypes';

/** 数值输出：保留 12 位有效数字，避免科学计数法中的长尾噪声。 */
function num(value: number): string {
  const normalized = Math.abs(value) < 1e-15 ? 0 : value;
  return String(Number(normalized.toPrecision(12)));
}

/** 节点编号列表按每行 8 个输出，保证每行不超过 132 列。 */
function idLines(ids: number[]): string[] {
  const lines: string[] = [];
  for (let index = 0; index < ids.length; index += 8) {
    lines.push(ids.slice(index, index + 8).join(', '));
  }
  return lines;
}

function addForce(target: Map<number, Vec3>, node: number, force: Vec3): void {
  const current = target.get(node) ?? [0, 0, 0];
  target.set(node, [current[0] + force[0], current[1] + force[1], current[2] + force[2]]);
}

/** 按面组实体 tag 收集节点；未知 tag 直接报错，不静默跳过。 */
function collectGroupNodes(
  mesh: MeshData,
  tags: number[],
  label: string,
  errors: string[],
): Set<number> {
  const nodes = new Set<number>();
  const groups = new Map(mesh.surfaceGroups.map((group) => [group.entityTag, group]));
  for (const tag of tags) {
    const group = groups.get(tag);
    if (!group) {
      errors.push(`${label} 引用了不存在的面组 ${tag}`);
      continue;
    }
    for (const triangleIndex of group.triangleIndices) {
      const base = triangleIndex * 3;
      if (
        !Number.isInteger(triangleIndex) ||
        base < 0 ||
        base + 2 >= mesh.surfaceTriangles.length
      ) {
        errors.push(`${label} 面组 ${tag} 的三角形索引 ${triangleIndex} 越界`);
        continue;
      }
      for (let offset = 0; offset < 3; offset += 1) {
        const node = mesh.surfaceTriangles[base + offset];
        if (!Number.isInteger(node) || node < 0 || node >= mesh.nodeCount) {
          errors.push(`${label} 面组 ${tag} 引用了非法节点编号 ${node}`);
          continue;
        }
        nodes.add(node);
      }
    }
  }
  return nodes;
}

/** 计算网格质心，用于判定表面三角形法向的朝向。 */
function meshCentroid(positions: readonly number[], nodeCount: number): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let index = 0; index < nodeCount; index += 1) {
    x += positions[index * 3];
    y += positions[index * 3 + 1];
    z += positions[index * 3 + 2];
  }
  return [x / nodeCount, y / nodeCount, z / nodeCount];
}

/** 三角形面积与朝外单位法向；退化三角形返回 null 并记录错误。 */
function triangleAreaAndOutwardNormal(
  positions: readonly number[],
  a: number,
  b: number,
  c: number,
  centroid: Vec3,
): { area: number; normal: Vec3 } | null {
  const ax = positions[a * 3];
  const ay = positions[a * 3 + 1];
  const az = positions[a * 3 + 2];
  const ux = positions[b * 3] - ax;
  const uy = positions[b * 3 + 1] - ay;
  const uz = positions[b * 3 + 2] - az;
  const vx = positions[c * 3] - ax;
  const vy = positions[c * 3 + 1] - ay;
  const vz = positions[c * 3 + 2] - az;
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  const twiceArea = Math.hypot(cx, cy, cz);
  if (!(twiceArea > 1e-12)) {
    return null;
  }
  let nx = cx / twiceArea;
  let ny = cy / twiceArea;
  let nz = cz / twiceArea;
  const mx = (positions[a * 3] + positions[b * 3] + positions[c * 3]) / 3 - centroid[0];
  const my = (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1]) / 3 - centroid[1];
  const mz = (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2]) / 3 - centroid[2];
  if (nx * mx + ny * my + nz * mz < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  return { area: twiceArea / 2, normal: [nx, ny, nz] };
}

export interface BuildSolverInputArgs {
  mesh: MeshData;
  simulation: SimulationCase;
  material: SolverMaterial;
}

/** 生成 CalculiX .inp 文本；任何错误都阻断求解，不产出半截输入文件。 */
export function buildSolverInput(args: BuildSolverInputArgs): SolverInputResult {
  const { mesh, simulation, material } = args;
  const errors: string[] = [];

  if (
    !Number.isFinite(mesh.nodeCount) ||
    mesh.nodeCount <= 0 ||
    mesh.nodes.length !== mesh.nodeCount * 3
  ) {
    errors.push('网格节点数据不完整，无法生成求解输入');
  }
  if (mesh.tetCount <= 0 || mesh.tets.length !== mesh.tetCount * 4) {
    errors.push('网格四面体单元数据不完整，无法生成求解输入');
  }
  if (mesh.quality.negativeVolumeCount > 0) {
    errors.push(`网格含 ${mesh.quality.negativeVolumeCount} 个翻转单元，必须重新生成网格`);
  }
  if (!(material.elasticModulus > 0)) {
    errors.push('材料弹性模量必须大于 0（MPa）');
  }
  if (!(material.poissonRatio > -1 && material.poissonRatio < 0.5)) {
    errors.push('材料泊松比必须处于 (-1, 0.5) 区间');
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const fixedNodes = new Set<number>();
  for (const condition of simulation.boundaryConditions) {
    if (condition.kind !== 'fixed-support') {
      errors.push(`不支持的边界条件类型「${condition.kind}」`);
      continue;
    }
    const nodes = collectGroupNodes(
      mesh,
      condition.faceGroupEntityTags,
      `固定约束 ${condition.id}`,
      errors,
    );
    for (const node of nodes) {
      fixedNodes.add(node);
    }
  }
  if (fixedNodes.size === 0) {
    errors.push('固定约束没有覆盖任何网格节点');
  }

  const nodalForces = new Map<number, Vec3>();
  const loadSummaries: SolverLoadSummary[] = [];

  for (const load of simulation.loads) {
    if (load.kind === 'force') {
      const magnitude = Math.hypot(...load.components);
      if (!(magnitude > 0)) {
        errors.push(`载荷 ${load.id} 的合力为 0`);
        continue;
      }
      const nodes = collectGroupNodes(mesh, load.faceGroupEntityTags, `集中力 ${load.id}`, errors);
      if (nodes.size === 0) {
        errors.push(`集中力 ${load.id} 没有覆盖任何网格节点`);
        continue;
      }
      const perNode: Vec3 = [
        load.components[0] / nodes.size,
        load.components[1] / nodes.size,
        load.components[2] / nodes.size,
      ];
      for (const node of nodes) {
        addForce(nodalForces, node, perNode);
      }
      loadSummaries.push({
        id: load.id,
        kind: 'force',
        nodeCount: nodes.size,
        totalForce: [perNode[0] * nodes.size, perNode[1] * nodes.size, perNode[2] * nodes.size],
      });
      continue;
    }

    if (load.kind === 'pressure') {
      if (!(load.value > 0)) {
        errors.push(`压力 ${load.id} 必须大于 0 MPa`);
        continue;
      }
      const nodes = collectGroupNodes(mesh, load.faceGroupEntityTags, `压力 ${load.id}`, errors);
      if (nodes.size === 0) {
        errors.push(`压力 ${load.id} 没有覆盖任何网格节点`);
        continue;
      }
      const centroid = meshCentroid(mesh.nodes, mesh.nodeCount);
      const groupTags = new Set(load.faceGroupEntityTags);
      const total: Vec3 = [0, 0, 0];
      const touched = new Map<number, Vec3>();
      for (const group of mesh.surfaceGroups) {
        if (!groupTags.has(group.entityTag)) {
          continue;
        }
        for (const triangleIndex of group.triangleIndices) {
          const base = triangleIndex * 3;
          if (base + 2 >= mesh.surfaceTriangles.length) {
            errors.push(`压力 ${load.id} 的三角形索引 ${triangleIndex} 越界`);
            continue;
          }
          const a = mesh.surfaceTriangles[base];
          const b = mesh.surfaceTriangles[base + 1];
          const c = mesh.surfaceTriangles[base + 2];
          const geometry = triangleAreaAndOutwardNormal(mesh.nodes, a, b, c, centroid);
          if (!geometry) {
            errors.push(`压力 ${load.id} 遇到退化三角形 ${triangleIndex}`);
            continue;
          }
          // 正值表示压入表面：沿外法向的反方向施加。
          const magnitude = (load.value * geometry.area) / 3;
          const force: Vec3 = [
            -geometry.normal[0] * magnitude,
            -geometry.normal[1] * magnitude,
            -geometry.normal[2] * magnitude,
          ];
          for (const node of [a, b, c]) {
            addForce(touched, node, force);
            total[0] += force[0];
            total[1] += force[1];
            total[2] += force[2];
          }
        }
      }
      for (const [node, force] of touched) {
        addForce(nodalForces, node, force);
      }
      loadSummaries.push({
        id: load.id,
        kind: 'pressure',
        nodeCount: touched.size,
        totalForce: total,
      });
      continue;
    }

    errors.push(`不支持的载荷类型「${String((load as { kind?: unknown }).kind)}」`);
  }

  const conflicting = [...fixedNodes].filter((node) => {
    const force = nodalForces.get(node);
    return force !== undefined && Math.hypot(...force) > 1e-12;
  });
  if (conflicting.length > 0) {
    errors.push(`固定约束与载荷作用在同一批节点上（${conflicting.length} 个），请检查面组选择`);
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }

  const lines: string[] = [
    '*HEADING',
    'EasyModel 3D linear static analysis',
    `** simulation=${simulation.id}, mesh=${mesh.sourceObjectId}`,
    `** generator=${mesh.generator}, material=${material.id} (${material.source ?? 'unknown'})`,
    '*NODE, NSET=NALL',
  ];
  for (let index = 0; index < mesh.nodeCount; index += 1) {
    lines.push(
      `${index + 1}, ${num(mesh.nodes[index * 3])}, ${num(mesh.nodes[index * 3 + 1])}, ${num(mesh.nodes[index * 3 + 2])}`,
    );
  }
  lines.push('*ELEMENT, TYPE=C3D4, ELSET=EALL');
  for (let index = 0; index < mesh.tetCount; index += 1) {
    const nodes = [0, 1, 2, 3].map((offset) => mesh.tets[index * 4 + offset] + 1);
    lines.push(`${index + 1}, ${nodes.join(', ')}`);
  }
  // 节点集必须使用与 *NODE 一致的 1 基编号；0 基索引会让 CalculiX 静默挂起。
  lines.push(
    '*NSET, NSET=NFIXED',
    ...idLines([...fixedNodes].map((node) => node + 1).sort((a, b) => a - b)),
  );
  lines.push(
    '*MATERIAL, NAME=EM3DMAT',
    '*ELASTIC',
    `${num(material.elasticModulus)}, ${num(material.poissonRatio)}`,
  );
  if (material.densityTonsPerMm3 !== undefined && material.densityTonsPerMm3 > 0) {
    lines.push('*DENSITY', num(material.densityTonsPerMm3));
  }
  lines.push(
    '*SOLID SECTION, ELSET=EALL, MATERIAL=EM3DMAT',
    '*STEP',
    '*STATIC',
    '*BOUNDARY',
    'NFIXED, 1, 3, 0.0',
    '*CLOAD',
  );
  for (const [node, force] of [...nodalForces.entries()].sort((a, b) => a[0] - b[0])) {
    for (let axis = 0; axis < 3; axis += 1) {
      if (Math.abs(force[axis]) > 1e-14) {
        lines.push(`${node + 1}, ${axis + 1}, ${num(force[axis])}`);
      }
    }
  }
  lines.push('*NODE FILE', 'U', '*EL FILE', 'S', '*END STEP', '');

  return {
    ok: true,
    value: {
      inpText: lines.join('\n'),
      nodeCount: mesh.nodeCount,
      elementCount: mesh.tetCount,
      fixedNodeCount: fixedNodes.size,
      loadedNodeCount: nodalForces.size,
      loads: loadSummaries,
      materialId: material.id,
    },
  };
}
