import { describe, expect, it } from 'vitest';
import { createCantileverMesh } from '../helpers/cantileverMesh';
import { buildSimulationResult } from '../../src/core/simulation/resultModel';
import type { SimulationResult } from '../../src/core/simulation/resultModel';
import {
  buildDisplacementCsv,
  buildStressCsv,
} from '../../src/core/postprocess/csvExport';
import type { ParsedSolverResult } from '../../src/core/simulation/solverTypes';

const mesh = createCantileverMesh({ length: 100, width: 10, height: 10, nx: 3, ny: 1, nz: 1 });

function buildResult(withStress: boolean): SimulationResult {
  const displacement = {
    name: 'DISP',
    components: ['D1', 'D2', 'D3'],
    rows: Array.from({ length: mesh.nodeCount }, (_, index) => ({
      entityId: index + 1,
      values: [0.01 * (index + 1), -0.001, 0.002],
    })),
  };
  const parsed: ParsedSolverResult = {
    stepCount: 1,
    displacement,
    maxDisplacementMagnitude: { entityId: mesh.nodeCount, value: 1 },
    warnings: [],
  };
  if (withStress) {
    parsed.stress = {
      name: 'STRESS',
      components: ['SXX', 'SYY', 'SZZ', 'SXY', 'SXZ', 'SYZ'],
      rows: Array.from({ length: mesh.tetCount }, (_, index) => ({
        entityId: index + 1,
        values: [12.5, 0, 0, 0, 0, 0],
      })),
    };
  }
  const built = buildSimulationResult(parsed, mesh, { meshObjectId: 'm', solverVersion: '2.22' });
  if (!built.ok) {
    throw new Error(built.errors.join(';'));
  }
  return built.value;
}

describe('buildDisplacementCsv', () => {
  it('表头带单位，行数与节点数一致且节点号为 1 基', () => {
    const csv = buildDisplacementCsv(mesh, buildResult(true));
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toContain('节点号');
    expect(lines[0]).toContain('UX (mm)');
    expect(lines[0]).toContain('位移量值 (mm)');
    expect(lines.length - 1).toBe(mesh.nodeCount);
    expect(lines[1].split(',')[0]).toBe('1');
    expect(lines[mesh.nodeCount].split(',')[0]).toBe(String(mesh.nodeCount));
  });

  it('数值为真实位移数据（首行、末行抽查）', () => {
    const csv = buildDisplacementCsv(mesh, buildResult(false));
    const lines = csv.trim().split('\r\n');
    const first = lines[1].split(',');
    expect(Number(first[4])).toBeCloseTo(0.01, 10);
    const last = lines[mesh.nodeCount].split(',');
    expect(Number(last[4])).toBeCloseTo(0.01 * mesh.nodeCount, 10);
    expect(Number(last[7])).toBeCloseTo(
      Math.hypot(0.01 * mesh.nodeCount, -0.001, 0.002),
      6,
    );
  });
});

describe('buildStressCsv', () => {
  it('有应力结果时生成节点应力表', () => {
    const csv = buildStressCsv(mesh, buildResult(true));
    expect(csv).not.toBeNull();
    const lines = (csv as string).trim().split('\r\n');
    expect(lines[0]).toContain('von Mises (MPa)');
    expect(lines.length - 1).toBe(mesh.nodeCount);
    expect(Number(lines[1].split(',')[4])).toBeGreaterThan(0);
  });

  it('没有应力结果时返回 null，由界面明确提示', () => {
    expect(buildStressCsv(mesh, buildResult(false))).toBeNull();
  });
});
