import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createPrimitiveGeometry } from '../../src/engines/geometry/primitiveGeometry';
import { measureGeometry } from '../../src/engines/geometry/meshMeasurement';
import { computeGeometryProperties } from '../../src/core/properties';

describe('三角网格实测', () => {
  it('长方体网格体积与解析值完全一致', () => {
    const geometry = createPrimitiveGeometry('box', { width: 100, height: 50, depth: 30 });
    const measurement = measureGeometry(geometry);
    geometry.dispose();

    expect(measurement.volume).toBeCloseTo(150000, 6);
    expect(measurement.surfaceArea).toBeCloseTo(19000, 6);
    expect(measurement.triangleCount).toBe(12);
  });

  it('球体网格体积略小于解析值，偏差在网格离散误差范围内', () => {
    const geometry = createPrimitiveGeometry('sphere', { radius: 30 });
    const measurement = measureGeometry(geometry);
    geometry.dispose();

    const analytic = computeGeometryProperties('sphere', { radius: 30 });
    expect(measurement.volume).toBeLessThan(analytic.volume);
    const deviation = (analytic.volume - measurement.volume) / analytic.volume;
    expect(deviation).toBeGreaterThan(0);
    expect(deviation).toBeLessThan(0.01);
  });

  it('圆柱体网格体积略小于解析值', () => {
    const geometry = createPrimitiveGeometry('cylinder', { radius: 25, height: 60 });
    const measurement = measureGeometry(geometry);
    geometry.dispose();

    const analytic = computeGeometryProperties('cylinder', { radius: 25, height: 60 });
    expect(measurement.volume).toBeLessThan(analytic.volume);
    const deviation = (analytic.volume - measurement.volume) / analytic.volume;
    expect(deviation).toBeGreaterThan(0);
    expect(deviation).toBeLessThan(0.01);
  });

  it('缩放矩阵按 s³ 影响体积、按 s² 影响表面积', () => {
    const geometry = createPrimitiveGeometry('box', { width: 100, height: 50, depth: 30 });
    const matrix = new THREE.Matrix4().makeScale(2, 2, 2);
    const measurement = measureGeometry(geometry, matrix);
    geometry.dispose();

    expect(measurement.volume).toBeCloseTo(150000 * 8, 3);
    expect(measurement.surfaceArea).toBeCloseTo(19000 * 4, 3);
  });

  it('位置与旋转不改变测得的体积与表面积', () => {
    const geometry = createPrimitiveGeometry('box', { width: 100, height: 50, depth: 30 });
    const matrix = new THREE.Matrix4().makeRotationZ(Math.PI / 4);
    matrix.setPosition(500, -200, 30);
    const measurement = measureGeometry(geometry, matrix);
    geometry.dispose();

    expect(measurement.volume).toBeCloseTo(150000, 3);
    expect(measurement.surfaceArea).toBeCloseTo(19000, 3);
  });

  it('空几何体返回零值而不是抛错', () => {
    const geometry = new THREE.BufferGeometry();
    const measurement = measureGeometry(geometry);
    geometry.dispose();

    expect(measurement.volume).toBe(0);
    expect(measurement.surfaceArea).toBe(0);
    expect(measurement.triangleCount).toBe(0);
  });
});
