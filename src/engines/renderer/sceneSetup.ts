import * as THREE from 'three';
import type { ViewportPalette } from './theme';

/** 默认相机位置（模型单位为 mm）。 */
export const DEFAULT_CAMERA_POSITION = new THREE.Vector3(180, 140, 220);

/** 默认相机观察目标。 */
export const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, 0, 0);

/** 默认视场角（度）。 */
export const DEFAULT_FOV = 45;

/** 近远裁剪面。 */
export const DEFAULT_NEAR = 0.1;
export const DEFAULT_FAR = 5000;

/** 网格辅助线覆盖范围与分段数。 */
export const GRID_SIZE = 400;
export const GRID_DIVISIONS = 20;

/** 坐标轴长度，需明显大于测试立方体尺寸才能看清 XYZ 方向。 */
export const AXES_SIZE = 90;

/** 坐标轴相对网格平面的抬升量（mm），用于避免深度冲突。 */
export const AXES_LIFT = 0.2;

/** 阶段 2 的测试立方体边长。 */
export const TEST_CUBE_SIZE = 60;

export function createScene(palette: ViewportPalette): THREE.Scene {
  const scene = new THREE.Scene();
  scene.name = 'em3d-scene';
  scene.background = new THREE.Color(palette.background);
  return scene;
}

export function createCamera(aspect: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(DEFAULT_FOV, aspect, DEFAULT_NEAR, DEFAULT_FAR);
  camera.name = 'em3d-camera';
  camera.position.copy(DEFAULT_CAMERA_POSITION);
  camera.lookAt(DEFAULT_CAMERA_TARGET);
  return camera;
}

/** 环境光 + 主方向光 + 补光，保证标准材质有稳定的明暗层次。 */
export function createLights(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'em3d-lights';

  const ambient = new THREE.AmbientLight(0xffffff, 0.62);
  ambient.name = 'ambient-light';

  const key = new THREE.DirectionalLight(0xffffff, 1.15);
  key.name = 'key-light';
  key.position.set(160, 220, 140);

  const fill = new THREE.DirectionalLight(0xdfe7ff, 0.32);
  fill.name = 'fill-light';
  fill.position.set(-180, 120, -160);

  group.add(ambient, key, fill);
  return group;
}

export function createGrid(palette: ViewportPalette): THREE.GridHelper {
  const grid = new THREE.GridHelper(
    GRID_SIZE,
    GRID_DIVISIONS,
    palette.gridCenter,
    palette.gridLine,
  );
  grid.name = 'em3d-grid';
  return grid;
}

export function createAxes(): THREE.AxesHelper {
  const axes = new THREE.AxesHelper(AXES_SIZE);
  axes.name = 'em3d-axes';
  // 抬高极小距离，避免与网格中心线处于同一深度平面而闪烁。
  axes.position.y = AXES_LIFT;
  return axes;
}

export function createTestCube(palette: ViewportPalette): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(TEST_CUBE_SIZE, TEST_CUBE_SIZE, TEST_CUBE_SIZE);
  const material = new THREE.MeshStandardMaterial({
    color: palette.model,
    roughness: 0.55,
    metalness: 0.12,
  });
  const cube = new THREE.Mesh(geometry, material);
  cube.name = 'test-cube';
  cube.position.set(0, TEST_CUBE_SIZE / 2, 0);
  return cube;
}
