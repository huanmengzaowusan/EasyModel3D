import { describe, expect, it } from 'vitest';
import { createCantileverMesh } from '../helpers/cantileverMesh';
import { buildSimulationResult } from '../../src/core/simulation/resultModel';
import { buildAnalysisReport } from '../../src/core/postprocess/report';
import type { ParsedSolverResult } from '../../src/core/simulation/solverTypes';
import type { SimulationCase } from '../../src/core/simulation/types';

const mesh = createCantileverMesh({ length: 100, width: 10, height: 10, nx: 2, ny: 1, nz: 1 });

const simulation: SimulationCase = {
  id: 'case-1',
  name: '悬臂梁静力学',
  meshObjectId: 'mesh-1',
  boundaryConditions: [{ id: 'bc-1', kind: 'fixed-support', faceGroupEntityTags: [1] }],
  loads: [
    { id: 'load-1', kind: 'force', faceGroupEntityTags: [2], components: [0, 0, -1000] },
    { id: 'load-2', kind: 'pressure', faceGroupEntityTags: [3], value: 0.5 },
  ],
  createdAt: '2026-12-20T00:00:00.000Z',
  modifiedAt: '2026-12-20T00:00:00.000Z',
};

function buildResult(withStress: boolean) {
  const parsed: ParsedSolverResult = {
    stepCount: 1,
    displacement: {
      name: 'DISP',
      components: ['D1', 'D2', 'D3'],
      rows: Array.from({ length: mesh.nodeCount }, (_, index) => ({
        entityId: index + 1,
        values: [0.001 * (index + 1), 0, 0],
      })),
    },
    maxDisplacementMagnitude: { entityId: mesh.nodeCount, value: 0.001 * mesh.nodeCount },
    warnings: withStress ? [] : ['求解结果中没有 STRESS 块，无法给出应力摘要'],
  };
  if (withStress) {
    parsed.stress = {
      name: 'STRESS',
      components: ['SXX', 'SYY', 'SZZ', 'SXY', 'SXZ', 'SYZ'],
      rows: Array.from({ length: mesh.tetCount }, (_, index) => ({
        entityId: index + 1,
        values: [25, 0, 0, 0, 0, 0],
      })),
    };
  }
  const built = buildSimulationResult(parsed, mesh, {
    meshObjectId: 'mesh-1',
    solverVersion: '2.22',
    solvedAt: '2026-12-20T08:00:00.000Z',
  });
  if (!built.ok) {
    throw new Error(built.errors.join(';'));
  }
  return built.value;
}

describe('buildAnalysisReport', () => {
  it('包含求解器版本、网格信息、边界条件与载荷', () => {
    const report = buildAnalysisReport({
      projectName: 'DemoPart',
      mesh,
      simulation,
      material: {
        name: '结构钢',
        elasticModulus: 210000,
        poissonRatio: 0.3,
        density: 7.85,
        source: '材料库默认值（GB/T 700）',
      },
      result: buildResult(true),
      solverVersion: '2.22',
      generatedAt: '2026-12-20T09:00:00.000Z',
    });

    expect(report).toContain('# EasyModel 3D 线弹性静力学分析报告');
    expect(report).toContain('DemoPart');
    expect(report).toContain('悬臂梁静力学');
    expect(report).toContain('CalculiX 2.22');
    expect(report).toContain(`节点数：${mesh.nodeCount}`);
    expect(report).toContain(`四面体单元（Tet4）：${mesh.tetCount}`);
    expect(report).toContain('固定约束');
    expect(report).toContain('集中力');
    expect(report).toContain('压力');
    expect(report).toContain('结构钢');
    expect(report).toContain('210000');
    expect(report).toContain('材料库默认值');
    expect(report).toContain('最大合位移');
    expect(report).toContain('最大 von Mises 应力');
    expect(report).toContain('长度 mm，力 N，应力 / 弹性模量 MPa');
    expect(report).toContain('教学与学习用途');
  });

  it('无应力结果时如实说明，不编造数值', () => {
    const report = buildAnalysisReport({
      projectName: 'P',
      mesh,
      simulation,
      material: null,
      result: buildResult(false),
      solverVersion: null,
    });
    expect(report).toContain('未返回可用的应力数据');
    expect(report).toContain('未分配材料');
    expect(report).toContain('CalculiX（版本未知）');
    expect(report).toContain('求解与解析警告');
    expect(report).toContain('STRESS');
    // 不应出现编造的应力极值标题。
    expect(report).not.toContain('最大 von Mises 应力：0');
  });

  it('极值节点号按 1 基显示', () => {
    const result = buildResult(true);
    const report = buildAnalysisReport({
      projectName: 'P',
      mesh,
      simulation,
      material: null,
      result,
      solverVersion: '2.22',
    });
    expect(report).toContain(`节点 ${result.maxDisplacement.nodeIndex + 1}`);
  });
});
