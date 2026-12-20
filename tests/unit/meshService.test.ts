import { describe, expect, it } from 'vitest';
import { buildMeshDataFromMsh } from '../../src/modules/simulation/meshService';

/** 最小 MSH 2.2 文件：一个四面体 + 一个三角形面组。 */
const SIMPLE_MSH = `$MeshFormat
2.2 0 8
$EndMeshFormat
$Nodes
4
1 0 0 0
2 1 0 0
3 0 1 0
4 0 0 1
$EndNodes
$Elements
2
1 2 2 1 1 1 2 3
2 4 2 1 1 1 2 3 4
$EndElements
`;

/** 金色 MSH：把节点 3 与 4 对调，形成负体积四面体。 */
const INVERTED_MSH = `$MeshFormat
2.2 0 8
$EndMeshFormat
$Nodes
4
1 0 0 0
2 1 0 0
3 0 0 1
4 0 1 0
$EndNodes
$Elements
2
1 2 2 1 1 1 2 3
2 4 2 1 1 1 2 3 4
$EndElements
`;

describe('MSH 转网格数据（阶段 9 前处理）', () => {
  const base = {
    sourceObjectId: 'body-1',
    sourceSignature: 'sig-1',
    mshText: SIMPLE_MSH,
    elementSize: 5,
  };

  it('解析节点/单元、面组、质量与生成器', () => {
    const result = buildMeshDataFromMsh({ ...base, gmshVersion: '4.13.1' });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.nodeCount).toBe(4);
    expect(result.value.tetCount).toBe(1);
    expect(result.value.surfaceGroups).toEqual([{ entityTag: 1, triangleIndices: [0] }]);
    expect(result.value.generator).toBe('Gmsh 4.13.1');
    expect(result.value.settings.elementSize).toBe(5);
    expect(result.value.quality.negativeVolumeCount).toBe(0);
    expect(result.value.quality.minVolume).toBeGreaterThan(0);
    expect(result.value.nodes).toHaveLength(12);
  });

  it('格式错误明确失败，不返回伪造网格', () => {
    const result = buildMeshDataFromMsh({ ...base, mshText: 'not a msh file' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.length).toBeGreaterThan(0);
    }
  });

  it('拒绝没有四面体的网格', () => {
    const surfaceOnly = `$MeshFormat
2.2 0 8
$EndMeshFormat
$Nodes
3
1 0 0 0
2 1 0 0
3 0 1 0
$EndNodes
$Elements
1
1 2 2 1 1 1 2 3
$EndElements
`;
    const result = buildMeshDataFromMsh({ ...base, mshText: surfaceOnly });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/四面体/);
    }
  });

  it('拒绝翻转单元并给出明确原因', () => {
    const result = buildMeshDataFromMsh({ ...base, mshText: INVERTED_MSH });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/翻转|负体积/);
    }
  });

  it('非法单元尺寸直接失败', () => {
    const result = buildMeshDataFromMsh({ ...base, elementSize: 0 });
    expect(result.ok).toBe(false);
  });
});
