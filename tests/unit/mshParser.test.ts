import { describe, expect, it } from 'vitest';
import { groupTrianglesByEntity, parseMsh22 } from '../../src/core/simulation/mshParser';

/** 手工构造的最小 MSH 2.2 fixture：6 节点、2 个 Tet4、4 个三角形、2 个跳过单元。 */
const VALID_MSH = [
  '$MeshFormat',
  '2.2 0 8',
  '$EndMeshFormat',
  '$Comments',
  '测试注释节，应整体跳过',
  '$EndComments',
  '$Nodes',
  '6',
  '1 0 0 0',
  '2 1 0 0',
  '3 0 1 0',
  '4 0 0 1',
  '5 2 0 0',
  '6 0 2 0',
  '$EndNodes',
  '$Elements',
  '8',
  '1 1 2 1 1 1 2',
  '2 15 2 1 1 3',
  '3 2 2 10 3 1 2 3',
  '4 2 2 10 4 1 2 4',
  '5 2 2 10 3 2 5 3',
  '6 4 2 10 0 1 2 3 4',
  '7 4 2 10 0 1 2 5 4',
  '8 2 1 7 1 3 4',
  '$EndElements',
  '',
].join('\r\n');

describe('MSH 2.2 解析器', () => {
  it('解析节点、四面体与三角形并压缩节点编号', () => {
    const result = parseMsh22(VALID_MSH);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error(result.errors.join('; '));
    }
    const mesh = result.value;
    expect(mesh.nodeCount).toBe(6);
    expect(mesh.positions).toHaveLength(18);
    // 节点 1 → 索引 0，坐标原样。
    expect(mesh.positions.slice(0, 3)).toEqual([0, 0, 0]);
    // 节点 5 → 索引 4。
    expect(mesh.positions.slice(12, 15)).toEqual([2, 0, 0]);

    expect(mesh.tetCount).toBe(2);
    expect(mesh.tets).toEqual([0, 1, 2, 3, 0, 1, 4, 3]);

    expect(mesh.triangles).toHaveLength(4);
    expect(mesh.triangles.map((t) => t.entityTag)).toEqual([3, 4, 3, 7]);
  });

  it('上报被跳过的单元类型且不静默丢弃', () => {
    const result = parseMsh22(VALID_MSH);
    if (!result.ok) {
      throw new Error(result.errors.join('; '));
    }
    expect(result.value.skippedElements).toBe(2);
    expect(result.value.skippedElementTypes).toEqual([1, 15]);
  });

  it('按几何实体 tag 分组表面三角形', () => {
    const result = parseMsh22(VALID_MSH);
    if (!result.ok) {
      throw new Error(result.errors.join('; '));
    }
    const grouped = groupTrianglesByEntity(result.value.triangles);
    expect(grouped.surfaceTriangleCount).toBe(4);
    expect(grouped.surfaceTriangles).toHaveLength(12);
    const tags = grouped.surfaceGroups.map((group) => group.entityTag);
    expect(tags).toEqual([3, 4, 7]);
    const group3 = grouped.surfaceGroups[0];
    expect(group3.triangleIndices).toEqual([0, 2]);
  });

  it('拒绝非 2.2 或二进制格式并给出明确错误', () => {
    const result = parseMsh22(VALID_MSH.replace('2.2 0 8', '4.1 0 8'));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(' ')).toContain('2.2');
    }
  });

  it('缺少节点节时报错', () => {
    const text = VALID_MSH.replace(/\$Nodes[\s\S]*\$EndNodes/, '');
    const result = parseMsh22(text);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('$Nodes'))).toBe(true);
    }
  });

  it('单元引用未定义节点时报错', () => {
    const text = VALID_MSH.replace('6 4 2 10 0 1 2 3 4', '6 4 2 10 0 1 2 3 99');
    const result = parseMsh22(text);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((error) => error.includes('99'))).toBe(true);
    }
  });

  it('节点计数与实际行数不符时报错', () => {
    const text = VALID_MSH.replace('$Nodes\r\n6', '$Nodes\r\n7');
    const result = parseMsh22(text);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(' ')).toContain('声明 7 个节点');
    }
  });

  it('只有表面三角形而没有四面体时报错', () => {
    const text = [
      '$MeshFormat',
      '2.2 0 8',
      '$EndMeshFormat',
      '$Nodes',
      '3',
      '1 0 0 0',
      '2 1 0 0',
      '3 0 1 0',
      '$EndNodes',
      '$Elements',
      '1',
      '1 2 2 10 3 1 2 3',
      '$EndElements',
      '',
    ].join('\r\n');
    const result = parseMsh22(text);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(' ')).toContain('四面体');
    }
  });

  it('兼容 LF 换行与多余空白', () => {
    const text = VALID_MSH.replace(/\r\n/g, '\n').replace(/\$Nodes\n/, '$Nodes\n  ');
    const result = parseMsh22(text);
    expect(result.ok).toBe(true);
  });
});
