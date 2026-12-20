import type { Camera, Scene } from 'three';

/** 视口配色主题，跟随界面明暗主题切换。 */
export type ViewportThemeName = 'dark' | 'light';

/**
 * 渲染表面：只声明本项目真正使用到的 Three.js 渲染器最小接口。
 * 这样单元测试可以注入轻量替身，无需真实 WebGL 上下文。
 */
export interface RendererSurface {
  readonly domElement: HTMLCanvasElement;
  setSize(width: number, height: number, updateStyle?: boolean): void;
  setPixelRatio(ratio: number): void;
  render(scene: Scene, camera: Camera): void;
  /** 返回最近一帧的绘制调用与三角面数量；替身可以不实现。 */
  getRenderInfo?(): { calls: number; triangles: number };
  dispose(): void;
}

/** 渲染表面工厂：默认创建真实的 WebGLRenderer，测试可替换为替身。 */
export type RendererFactory = (container: HTMLElement) => RendererSurface;

/** 相机姿态快照，用于界面显示真实相机状态。 */
export interface CameraInfo {
  position: [number, number, number];
  target: [number, number, number];
  distance: number;
}

/** 视口运行时统计，用于 HUD 展示真实渲染数据。 */
export interface ViewportStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  camera: CameraInfo;
}

export interface ViewportEngineOptions {
  /** 承载画布的容器元素。 */
  container: HTMLElement;
  theme?: ViewportThemeName;
  /** 注入渲染表面工厂，测试用替身替换真实 WebGL。 */
  createRenderer?: RendererFactory;
  /** 统计回调，约每 500ms 触发一次。 */
  onStats?: (stats: ViewportStats) => void;
  /** 初始化失败回调（WebGL 不可用等）。 */
  onError?: (error: Error) => void;
}
