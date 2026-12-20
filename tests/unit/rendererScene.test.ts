import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  AXES_SIZE,
  DEFAULT_CAMERA_POSITION,
  DEFAULT_FOV,
  GRID_DIVISIONS,
  GRID_SIZE,
  TEST_CUBE_SIZE,
  createAxes,
  createCamera,
  createGrid,
  createLights,
  createScene,
  createTestCube,
} from '../../src/engines/renderer/sceneSetup';
import { VIEWPORT_PALETTES } from '../../src/engines/renderer/theme';

describe('三维场景构建', () => {
  it('场景带有背景色并按主题取色', () => {
    const scene = createScene(VIEWPORT_PALETTES.dark);
    expect(scene.background).toBeInstanceOf(THREE.Color);
    expect((scene.background as THREE.Color).getHex()).toBe(VIEWPORT_PALETTES.dark.background);
    expect(createScene(VIEWPORT_PALETTES.light).background).toBeInstanceOf(THREE.Color);
  });

  it('相机使用默认视场角、位置与目标', () => {
    const camera = createCamera(2);
    expect(camera.fov).toBe(DEFAULT_FOV);
    expect(camera.aspect).toBe(2);
    expect(camera.position.equals(DEFAULT_CAMERA_POSITION)).toBe(true);
  });

  it('灯光包含环境光与两盏方向光', () => {
    const lights = createLights();
    const types = lights.children.map((child) => child.type);
    expect(types).toContain('AmbientLight');
    expect(types.filter((type) => type === 'DirectionalLight')).toHaveLength(2);
  });

  it('网格辅助线覆盖范围与分段数符合设定', () => {
    const grid = createGrid(VIEWPORT_PALETTES.dark);
    expect(grid).toBeInstanceOf(THREE.GridHelper);

    // GridHelper 每个分段绘制两条线段，共 (divisions + 1) * 4 个顶点。
    const positions = grid.geometry.getAttribute('position');
    expect(positions.count).toBe((GRID_DIVISIONS + 1) * 4);

    grid.geometry.computeBoundingBox();
    const box = grid.geometry.boundingBox;
    expect(box?.max.x).toBeCloseTo(GRID_SIZE / 2);
    expect(box?.max.z).toBeCloseTo(GRID_SIZE / 2);
  });

  it('坐标轴长度符合设定', () => {
    const axes = createAxes();
    expect(axes).toBeInstanceOf(THREE.AxesHelper);

    const positions = axes.geometry.getAttribute('position');
    expect(positions.count).toBe(6);

    axes.geometry.computeBoundingBox();
    const box = axes.geometry.boundingBox;
    expect(box?.max.x).toBeCloseTo(AXES_SIZE);
    expect(box?.max.y).toBeCloseTo(AXES_SIZE);
    expect(box?.max.z).toBeCloseTo(AXES_SIZE);
  });

  it('测试立方体使用标准材质与正确尺寸', () => {
    const cube = createTestCube(VIEWPORT_PALETTES.dark);
    expect(cube).toBeInstanceOf(THREE.Mesh);
    expect(cube.geometry).toBeInstanceOf(THREE.BoxGeometry);
    const parameters = (cube.geometry as THREE.BoxGeometry).parameters;
    expect(parameters.width).toBe(TEST_CUBE_SIZE);
    expect(parameters.height).toBe(TEST_CUBE_SIZE);
    expect(parameters.depth).toBe(TEST_CUBE_SIZE);
    expect(cube.material).toBeInstanceOf(THREE.MeshStandardMaterial);
  });
});
