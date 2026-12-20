import { describe, expect, it } from 'vitest';
import {
  computeCentroid,
  computeGeometryProperties,
  computeLocalCentroid,
  computeMass,
} from '../../src/core/properties';
import { convertVolume } from '../../src/core/units';
import type { Transform3D } from '../../src/core/types/document';

function transform(scale: [number, number, number] = [1, 1, 1]): Transform3D {
  return { position: [0, 0, 0], rotation: [0, 0, 0], scale };
}

describe('几何属性解析计算', () => {
  it('长方体 100×50×30 的体积为 150000 mm³，等于 150 cm³', () => {
    const properties = computeGeometryProperties('box', { width: 100, height: 50, depth: 30 });

    expect(properties.volume).toBe(150000);
    expect(convertVolume(properties.volume, 'mm3', 'cm3')).toBeCloseTo(150, 10);
  });

  it('长方体 100×50×30 的表面积为 19000 mm²', () => {
    const properties = computeGeometryProperties('box', { width: 100, height: 50, depth: 30 });

    expect(properties.surfaceArea).toBe(19000);
    expect(properties.surfaceAreaNote).toBeNull();
  });

  it('验收案例：密度 7.85 g/cm³ 时质量为 1177.5 g', () => {
    const properties = computeGeometryProperties('box', { width: 100, height: 50, depth: 30 });
    const mass = computeMass(properties.volume, 7.85);

    expect(mass).toBeCloseTo(1177.5, 10);
  });

  it('球体体积与表面积符合解析公式', () => {
    const radius = 30;
    const properties = computeGeometryProperties('sphere', { radius });

    expect(properties.volume).toBeCloseTo((4 / 3) * Math.PI * radius ** 3, 6);
    expect(properties.surfaceArea).toBeCloseTo(4 * Math.PI * radius ** 2, 6);
  });

  it('圆柱体体积与表面积符合解析公式', () => {
    const radius = 25;
    const height = 60;
    const properties = computeGeometryProperties('cylinder', { radius, height });

    expect(properties.volume).toBeCloseTo(Math.PI * radius ** 2 * height, 6);
    expect(properties.surfaceArea).toBeCloseTo(
      2 * Math.PI * radius ** 2 + 2 * Math.PI * radius * height,
      6,
    );
  });

  it('圆锥体体积与表面积符合解析公式', () => {
    const radius = 25;
    const height = 60;
    const properties = computeGeometryProperties('cone', { radius, height });

    expect(properties.volume).toBeCloseTo((1 / 3) * Math.PI * radius ** 2 * height, 6);
    expect(properties.surfaceArea).toBeCloseTo(
      Math.PI * radius ** 2 + Math.PI * radius * Math.sqrt(radius ** 2 + height ** 2),
      6,
    );
  });

  it('缩放按 |sx·sy·sz| 计入体积，镜像不改变体积', () => {
    const scaled = computeGeometryProperties(
      'box',
      { width: 100, height: 50, depth: 30 },
      transform([2, 1, 1]),
    );
    const mirrored = computeGeometryProperties(
      'box',
      { width: 100, height: 50, depth: 30 },
      transform([-1, 1, 1]),
    );

    expect(scaled.volume).toBe(300000);
    expect(scaled.volumeScale).toBe(2);
    expect(mirrored.volume).toBe(150000);
  });

  it('长方体在任意缩放下表面积都按各面方向精确缩放', () => {
    const properties = computeGeometryProperties(
      'box',
      { width: 100, height: 50, depth: 30 },
      transform([2, 1, 1]),
    );

    // ±X 面 2·h·d 乘 |sy·sz|；±Y 面 2·w·d 乘 |sx·sz|；±Z 面 2·w·h 乘 |sx·sy|。
    expect(properties.surfaceArea).toBe(3000 + 12000 + 20000);
    expect(properties.uniformScale).toBe(false);
  });

  it('非均匀缩放时球体表面积无闭式解，给出明确说明', () => {
    const properties = computeGeometryProperties('sphere', { radius: 30 }, transform([2, 1, 1]));

    expect(properties.surfaceArea).toBeNull();
    expect(properties.surfaceAreaNote).toContain('非均匀缩放');
    expect(properties.volume).toBeCloseTo((4 / 3) * Math.PI * 30 ** 3 * 2, 6);
  });

  it('均匀缩放时球体表面积按 s² 缩放', () => {
    const properties = computeGeometryProperties('sphere', { radius: 30 }, transform([2, 2, 2]));

    expect(properties.surfaceArea).toBeCloseTo(4 * Math.PI * 30 ** 2 * 4, 6);
    expect(properties.surfaceAreaNote).toBeNull();
  });

  it('圆锥体重心位于底面之上 h/4 处，其余几何体重心在几何中心', () => {
    expect(computeLocalCentroid('cone', { radius: 25, height: 60 })).toEqual([0, -15, 0]);
    expect(computeLocalCentroid('box', { width: 10, height: 20, depth: 30 })).toEqual([0, 0, 0]);
    expect(computeLocalCentroid('sphere', { radius: 10 })).toEqual([0, 0, 0]);
    expect(computeLocalCentroid('cylinder', { radius: 10, height: 20 })).toEqual([0, 0, 0]);
  });

  it('重心随位置与旋转一起变换', () => {
    const centroid = computeCentroid(
      'cone',
      { radius: 25, height: 60 },
      { position: [10, 20, 30], rotation: [0, 0, 0], scale: [1, 1, 1] },
    );

    expect(centroid[0]).toBeCloseTo(10, 10);
    expect(centroid[1]).toBeCloseTo(5, 10);
    expect(centroid[2]).toBeCloseTo(30, 10);
  });

  it('质量计算拒绝非法密度', () => {
    expect(() => computeMass(150000, 0)).toThrow(/密度/);
    expect(() => computeMass(Number.NaN, 7.85)).toThrow(/有限/);
  });
});
