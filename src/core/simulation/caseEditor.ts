/**
 * 分析工况编辑的纯函数（核心领域层，阶段 9）。
 *
 * 界面只通过这些函数增删边界条件与载荷：
 * - 所有新增项都带稳定 ID，且施加面组非空；
 * - 载荷数值必须有限，压力必须为正；
 * - 不认识的类型不会被静默保留，编辑入口只接受受支持的类型。
 *
 * 单位：力 N，压力 MPa（= N/mm²），与 MeshData / 求解器输入保持一致。
 */

import { createId } from '../types/document';
import type {
  BoundaryCondition,
  FixedSupport,
  ForceLoad,
  Load,
  PressureLoad,
  SimulationCase,
} from './types';
import type { Vec3 } from '../types/document';

/** 创建引用指定网格对象的空工况。 */
export function createSimulationCase(meshObjectId: string, name = '静力学工况 1'): SimulationCase {
  return {
    id: createId('case'),
    name,
    meshObjectId,
    boundaryConditions: [],
    loads: [],
  };
}

/** 新增固定约束；未指定面组时返回原工况。 */
export function addFixedSupport(
  simulation: SimulationCase,
  faceGroupEntityTags: number[],
): SimulationCase {
  const tags = normalizeTags(faceGroupEntityTags);
  if (tags.length === 0) {
    return simulation;
  }
  const condition: FixedSupport = {
    id: createId('support'),
    kind: 'fixed-support',
    faceGroupEntityTags: tags,
  };
  return {
    ...simulation,
    boundaryConditions: [...simulation.boundaryConditions, condition],
  };
}

/** 新增集中力载荷；力向量必须全部有限。 */
export function addForceLoad(
  simulation: SimulationCase,
  faceGroupEntityTags: number[],
  components: Vec3,
): SimulationCase | null {
  const tags = normalizeTags(faceGroupEntityTags);
  if (tags.length === 0 || !components.every((value) => Number.isFinite(value))) {
    return null;
  }
  const load: ForceLoad = {
    id: createId('force'),
    kind: 'force',
    faceGroupEntityTags: tags,
    components: [...components] as Vec3,
  };
  return { ...simulation, loads: [...simulation.loads, load] };
}

/** 新增压力载荷；压力值必须有限且大于 0。 */
export function addPressureLoad(
  simulation: SimulationCase,
  faceGroupEntityTags: number[],
  value: number,
): SimulationCase | null {
  const tags = normalizeTags(faceGroupEntityTags);
  if (tags.length === 0 || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  const load: PressureLoad = {
    id: createId('pressure'),
    kind: 'pressure',
    faceGroupEntityTags: tags,
    value,
  };
  return { ...simulation, loads: [...simulation.loads, load] };
}

/** 删除一个边界条件或载荷；ID 不存在时返回原工况。 */
export function removeCaseItem(simulation: SimulationCase, itemId: string): SimulationCase {
  const boundaryConditions: BoundaryCondition[] = simulation.boundaryConditions.filter(
    (item) => item.id !== itemId,
  );
  const loads: Load[] = simulation.loads.filter((item) => item.id !== itemId);
  if (
    boundaryConditions.length === simulation.boundaryConditions.length &&
    loads.length === simulation.loads.length
  ) {
    return simulation;
  }
  return { ...simulation, boundaryConditions, loads };
}

/** 去重、排序并过滤无效面组 tag。 */
function normalizeTags(tags: readonly number[]): number[] {
  return [...new Set(tags)].filter((tag) => Number.isInteger(tag) && tag > 0).sort((a, b) => a - b);
}

/** 生成用于界面显示的载荷摘要（带单位）。 */
export function describeLoad(load: Load): string {
  const faces = load.faceGroupEntityTags.join(', ');
  if (load.kind === 'force') {
    const [x, y, z] = load.components;
    return `集中力 (${x}, ${y}, ${z}) N · 面组 ${faces}`;
  }
  return `压力 ${load.value} MPa · 面组 ${faces}`;
}

/** 生成用于界面显示的边界条件摘要。 */
export function describeBoundaryCondition(condition: BoundaryCondition): string {
  return `固定约束（全自由度）· 面组 ${condition.faceGroupEntityTags.join(', ')}`;
}
