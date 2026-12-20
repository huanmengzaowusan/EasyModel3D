import { describe, expect, it } from 'vitest';
import { createEmptySketch } from '../../src/core/sketch/types';
import { propertiesService } from '../../src/modules/properties/propertiesService';
import type { ModelObject, PrimitiveParameters } from '../../src/core/types/document';

function createBox(
  id: string,
  materialId: string | null = null,
  parameters: Record<string, number> = { width: 100, height: 50, depth: 30 },
): ModelObject {
  return {
    id,
    name: '长方体 1',
    kind: 'primitive',
    primitiveType: 'box',
    parameters: parameters as unknown as PrimitiveParameters,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    materialId,
    visible: true,
  };
}

describe('工程属性服务', () => {
  it('长方体 100×50×30 的体积与表面积正确', () => {
    const properties = propertiesService.getObjectProperties(createBox('body-1'));

    expect(properties).not.toBeNull();
    expect(properties?.volume).toBe(150000);
    expect(properties?.surfaceArea).toBe(19000);
    expect(properties?.surfaceAreaNote).toBeNull();
  });

  it('未指定材料时质量为空并说明原因', () => {
    const properties = propertiesService.getObjectProperties(createBox('body-1'));

    expect(properties?.mass).toBeNull();
    expect(properties?.material).toBeNull();
  });

  it('指定 Q235 钢材后质量为 1177.5 g', () => {
    const properties = propertiesService.getObjectProperties(createBox('body-1', 'steel-q235'));

    expect(properties?.mass).toBeCloseTo(1177.5, 6);
    expect(properties?.material?.grade).toBe('Q235');
  });

  it('网格实测体积与解析体积的偏差被记录下来', () => {
    const properties = propertiesService.getObjectProperties(createBox('body-1'));

    expect(properties?.meshVolume).toBeCloseTo(150000, 6);
    expect(properties?.meshVolumeDeviation).toBeCloseTo(0, 6);
    expect(properties?.triangleCount).toBe(12);
  });

  it('球体的网格实测体积小于解析体积，偏差被如实记录', () => {
    const sphere: ModelObject = {
      id: 'body-2',
      name: '球体 1',
      kind: 'primitive',
      primitiveType: 'sphere',
      parameters: { radius: 30 },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    };

    const properties = propertiesService.getObjectProperties(sphere);

    expect(properties?.meshVolume).toBeLessThan(properties?.volume ?? 0);
    expect(properties?.meshVolumeDeviation).toBeLessThan(0);
  });

  it('参数修改后工程属性同步更新', () => {
    const before = propertiesService.getObjectProperties(createBox('body-1'));
    const after = propertiesService.getObjectProperties(
      createBox('body-1', null, { width: 200, height: 50, depth: 30 }),
    );

    expect(before?.volume).toBe(150000);
    expect(after?.volume).toBe(300000);
  });

  it('工程汇总统计总体积、总质量与未指定材料的数量', () => {
    const summary = propertiesService.getProjectSummary([
      createBox('body-1', 'steel-q235'),
      createBox('body-2', null),
    ]);

    expect(summary.objectCount).toBe(2);
    expect(summary.totalVolume).toBe(300000);
    expect(summary.totalSurfaceArea).toBe(38000);
    expect(summary.objectsWithMaterial).toBe(1);
    expect(summary.objectsWithoutMaterial).toBe(1);
    expect(summary.totalMass).toBeCloseTo(1177.5, 6);
    expect(summary.materialsInUse).toHaveLength(1);
    expect(summary.materialsInUse[0].material.grade).toBe('Q235');
  });

  it('非基础几何体没有工程属性', () => {
    const generic: ModelObject = {
      id: 'body-3',
      name: '草图 1',
      kind: 'sketch',
      sketch: createEmptySketch(),
      parameters: {},
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
    };

    expect(propertiesService.getObjectProperties(generic)).toBeNull();
    expect(propertiesService.getObjectProperties(null)).toBeNull();
  });
});
