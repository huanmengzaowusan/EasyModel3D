/**
 * 真实 CalculiX 求解验证（阶段 10 验收）。
 *
 * 默认在 ccx 可执行文件路径可探测时运行；也可通过环境变量 EM3D_CCX_PATH 指定。
 * 未安装求解器时整组跳过，并在报告中明确标注「未实机验证」，不伪造结果。
 *
 * 验证内容：悬臂梁自由端集中力 → 解析解对比 + 网格加密误差变化。
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cantileverTheory, relativeError } from '../../src/core/simulation/cantileverTheory';
import { parseFrd } from '../../src/core/simulation/frdParser';
import { buildSolverInput } from '../../src/core/simulation/inpWriter';
import { toCalculixDensity } from '../../src/core/simulation/solverTypes';
import type { SimulationCase } from '../../src/core/simulation/types';
import { createCantileverMesh } from '../helpers/cantileverMesh';

function findCcx(): string | null {
  const explicit = process.env['EM3D_CCX_PATH'];
  if (explicit && existsSync(explicit)) return explicit;
  const executables =
    process.platform === 'win32' ? ['ccx.exe', 'ccx_static.exe', 'ccx_dynamic.exe'] : ['ccx'];
  for (const dir of (process.env.PATH ?? '').split(path.delimiter)) {
    for (const executable of executables) {
      const candidate = path.join(dir, executable);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

const ccxPath = findCcx();

/** 运行一次真实求解，返回 FRD 文本与统计。 */
function runCase(nx: number, ny: number, nz: number) {
  if (!ccxPath) throw new Error('CalculiX 未安装');
  const mesh = createCantileverMesh({ length: 100, width: 10, height: 10, nx, ny, nz });
  const simulation: SimulationCase = {
    id: 'cantilever',
    name: '悬臂梁',
    meshObjectId: 'mesh-1',
    boundaryConditions: [{ id: 'fixed', kind: 'fixed-support', faceGroupEntityTags: [1] }],
    loads: [
      { id: 'tip-force', kind: 'force', faceGroupEntityTags: [2], components: [0, -1000, 0] },
    ],
    createdAt: '2026-12-20T00:00:00.000Z',
    modifiedAt: '2026-12-20T00:00:00.000Z',
  };
  const input = buildSolverInput({
    mesh,
    simulation,
    material: {
      id: 'steel-q235',
      name: 'Q235',
      elasticModulus: 210000,
      poissonRatio: 0.3,
      densityTonsPerMm3: toCalculixDensity(7.85),
    },
  });
  expect(input.ok).toBe(true);
  if (!input.ok) throw new Error(input.errors.join('; '));

  const workDir = path.join(tmpdir(), `em3d-solver-test-${Date.now()}-${nx}x${ny}x${nz}`);
  mkdirSync(workDir, { recursive: true });
  try {
    writeFileSync(path.join(workDir, 'beam.inp'), input.value.inpText, 'utf8');
    const run = spawnSync(ccxPath, ['beam'], {
      cwd: workDir,
      encoding: 'utf8',
      timeout: Number(process.env['EM3D_SOLVER_TIMEOUT'] ?? 180_000),
    });
    if (process.env['EM3D_DEBUG_KEEP'] === '1') {
      console.warn(
        'DEBUG_WORKDIR',
        workDir,
        'loaded=',
        input.value.loadedNodeCount,
        'fixed=',
        input.value.fixedNodeCount,
      );
      console.warn('DEBUG_LOG', `${run.stdout ?? ''}${run.stderr ?? ''}`.slice(-2000));
    }
    expect(run.error).toBeUndefined();
    expect(run.status).toBe(0);
    const frdPath = path.join(workDir, 'beam.frd');
    expect(existsSync(frdPath)).toBe(true);
    const parsed = parseFrd(readFileSync(frdPath, 'utf8'), mesh.nodeCount);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    return {
      parsed: parsed.value,
      stats: input.value,
      log: `${run.stdout ?? ''}${run.stderr ?? ''}`,
    };
  } finally {
    if (process.env['EM3D_DEBUG_KEEP'] !== '1') {
      rmSync(workDir, { recursive: true, force: true });
    }
  }
}

describe.skipIf(ccxPath === null)('真实 CalculiX 悬臂梁验证', () => {
  it('位移与应力接近经典梁理论，网格加密后误差下降', () => {
    const theory = cantileverTheory({
      force: 1000,
      length: 100,
      width: 10,
      height: 10,
      youngModulus: 210000,
    });
    expect(theory).not.toBeNull();
    if (!theory) return;

    const coarse = runCase(10, 2, 2);
    const fine = runCase(30, 6, 6);
    const coarseError = relativeError(
      coarse.parsed.maxDisplacementMagnitude.value,
      theory.tipDeflection,
    );
    const fineError = relativeError(
      fine.parsed.maxDisplacementMagnitude.value,
      theory.tipDeflection,
    );

    console.warn(
      'CANTILEVER_CHECK',
      JSON.stringify({
        theory: theory.tipDeflection,
        coarse: coarse.parsed.maxDisplacementMagnitude.value,
        fine: fine.parsed.maxDisplacementMagnitude.value,
        coarseError,
        fineError,
      }),
    );
    // 线性 Tet4 常应变单元在弯曲中显著偏硬，粗网格偏差会很大；
    // 这里验证的是「误差随网格加密下降」且细网格进入工程教学可接受区间。
    expect(coarseError).toBeLessThan(0.75);
    expect(fineError).toBeLessThan(0.25);
    expect(fineError).toBeLessThanOrEqual(coarseError + 0.02);

    const stress = fine.parsed.maxVonMises;
    expect(stress).toBeDefined();
    if (stress) {
      // 固定端应力集中使有限元峰值高于名义弯曲应力，保持同一量级即可。
      expect(stress.value / theory.maxBendingStress).toBeGreaterThan(0.5);
      expect(stress.value / theory.maxBendingStress).toBeLessThan(2.5);
    }
    expect(fine.stats.loadedNodeCount).toBeGreaterThan(0);
    expect(fine.log.length).toBeGreaterThan(0);
  }, 400_000);
});
