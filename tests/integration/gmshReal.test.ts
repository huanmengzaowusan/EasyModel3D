/**
 * 真实 Gmsh 网格解析验证（阶段 9 验收）。
 *
 * 需要一份由真实 Gmsh 生成的 MSH 2.2 ASCII 文件：
 *   EM3D_GMSH_MSH=<path-to-real.msh> npm test -- tests/integration/gmshReal.test.ts
 *
 * 生成脚本：scripts/verify-gmsh-real.py（需本机可导入 gmsh Python 模块）。
 * 未设置路径或文件不存在时跳过，不影响默认测试。
 */

import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildMeshDataFromMsh } from '../../src/modules/simulation/meshService';

const mshPath = process.env['EM3D_GMSH_MSH'];
const available = typeof mshPath === 'string' && mshPath !== '' && existsSync(mshPath);
const describeReal = available ? describe : describe.skip;

describeReal('真实 Gmsh 输出的 MSH 2.2 网格', () => {
  const built = available
    ? buildMeshDataFromMsh({
        sourceObjectId: 'real-box',
        sourceSignature: 'real-signature',
        mshText: readFileSync(mshPath as string, 'utf8'),
        elementSize: 2,
        gmshVersion: 'real-gmsh',
      })
    : null;

  it('解析成功，节点与单元数量为正', () => {
    expect(built?.ok).toBe(true);
    if (!built || !built.ok) {
      return;
    }
    expect(built.value.nodeCount).toBeGreaterThan(0);
    expect(built.value.tetCount).toBeGreaterThan(0);
    expect(built.value.nodes.length).toBe(built.value.nodeCount * 3);
    expect(built.value.tets.length).toBe(built.value.tetCount * 4);
  });

  it('质量摘要有效：没有翻转单元且网格体积为正', () => {
    expect(built?.ok).toBe(true);
    if (!built || !built.ok) {
      return;
    }
    expect(built.value.quality.negativeVolumeCount).toBe(0);
    expect(built.value.quality.minVolume).toBeGreaterThan(0);
    expect(built.value.quality.meshVolume).toBeGreaterThan(0);
    expect(built.value.quality.maxAspectRatio).toBeGreaterThanOrEqual(1);
  });

  it('表面面组可用于约束与载荷，生成器可追溯', () => {
    expect(built?.ok).toBe(true);
    if (!built || !built.ok) {
      return;
    }
    expect(built.value.surfaceGroups.length).toBeGreaterThan(0);
    expect(built.value.surfaceTriangleCount).toBeGreaterThan(0);
    const totalGrouped = built.value.surfaceGroups.reduce(
      (sum, group) => sum + group.triangleIndices.length,
      0,
    );
    expect(totalGrouped).toBe(built.value.surfaceTriangleCount);
    expect(built.value.generator).toBe('Gmsh real-gmsh');
  });
});
