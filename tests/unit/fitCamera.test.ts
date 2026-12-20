import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { computeFitPose } from '../../src/engines/renderer/fitCamera';

function createCamera(aspect: number): THREE.PerspectiveCamera {
  return new THREE.PerspectiveCamera(45, aspect, 0.1, 5000);
}

describe('相机适配计算', () => {
  it('相机沿给定方向偏离包围盒中心', () => {
    const box = new THREE.Box3(new THREE.Vector3(-50, -50, -50), new THREE.Vector3(50, 50, 50));
    const pose = computeFitPose(box, createCamera(1), new THREE.Vector3(0, 0, 1), 1);

    expect(pose.target.x).toBeCloseTo(0);
    expect(pose.target.y).toBeCloseTo(0);
    expect(pose.target.z).toBeCloseTo(0);
    expect(pose.position.x).toBeCloseTo(0);
    expect(pose.position.y).toBeCloseTo(0);
    expect(pose.position.z).toBeCloseTo(pose.distance);
    expect(pose.distance).toBeGreaterThan(50);
  });

  it('余量系数按比例放大相机距离', () => {
    const box = new THREE.Box3(new THREE.Vector3(-40, -40, -40), new THREE.Vector3(40, 40, 40));
    const camera = createCamera(1);
    const near = computeFitPose(box, camera, new THREE.Vector3(0, 0, 1), 1);
    const far = computeFitPose(box, camera, new THREE.Vector3(0, 0, 1), 2);

    expect(far.distance).toBeCloseTo(near.distance * 2, 5);
  });

  it('视口越窄需要的相机距离越远', () => {
    const box = new THREE.Box3(new THREE.Vector3(-200, -50, -50), new THREE.Vector3(200, 50, 50));
    const wide = computeFitPose(box, createCamera(2), new THREE.Vector3(0, 0, 1), 1);
    const narrow = computeFitPose(box, createCamera(0.5), new THREE.Vector3(0, 0, 1), 1);

    expect(narrow.distance).toBeGreaterThan(wide.distance);
  });

  it('空包围盒不会产生非法距离', () => {
    const box = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
    const pose = computeFitPose(box, createCamera(1));

    expect(Number.isFinite(pose.distance)).toBe(true);
    expect(pose.distance).toBeGreaterThan(0);
  });

  it('零向量观察方向回退到默认方向', () => {
    const box = new THREE.Box3(new THREE.Vector3(-10, -10, -10), new THREE.Vector3(10, 10, 10));
    const pose = computeFitPose(box, createCamera(1), new THREE.Vector3(0, 0, 0), 1);

    expect(Number.isFinite(pose.distance)).toBe(true);
    expect(pose.position.length()).toBeGreaterThan(0);
  });
});
