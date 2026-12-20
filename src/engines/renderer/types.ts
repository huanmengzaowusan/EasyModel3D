import type { BufferGeometry, Camera, Scene } from 'three';
import type { ModelObject, Transform3D } from '../../core/types/document';
import type { TransformMode } from '../../core/types/viewport';

export type { TransformMode };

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

/** 渲染表面工厂：默认创建真实的 WebGL 渲染器，测试可替换为替身。 */
export type RendererFactory = (container: HTMLElement) => RendererSurface;

/**
 * 显示几何提供器。
 *
 * 渲染层不直接依赖业务服务：特征与实体的 B-rep 显示网格由应用层
 * 通过本回调注入，渲染层只负责把拿到的几何体挂到场景里。
 * 返回 null 表示该对象暂时没有可显示的几何数据（例如内核尚未就绪）。
 */
export type DisplayGeometryProvider = (
  object: ModelObject,
  objects: ModelObject[],
) => BufferGeometry | null;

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
  /** 显示几何提供器：返回特征 / 实体的 B-rep 显示网格（局部坐标）。 */
  meshProvider?: DisplayGeometryProvider;
  /** 统计回调，约每 500ms 触发一次。 */
  onStats?: (stats: ViewportStats) => void;
  /** 初始化失败回调（WebGL 不可用等）。 */
  onError?: (error: Error) => void;
  /** 拾取回调：命中模型时给出对象 ID，点击空白处给出 null。 */
  onPick?: (objectId: string | null) => void;
  /** 悬停回调：用于高亮提示。 */
  onHover?: (objectId: string | null) => void;
  /** 变换手柄回调：拖动过程中把新的变换写回工程文档。 */
  onTransformChange?: (objectId: string, transform: Transform3D) => void;
  /** 变换手柄开始拖动：用于把一次连续拖拽合并为一步历史。 */
  onTransformStart?: (objectId: string) => void;
  /** 变换手柄结束拖动：一次连续拖拽到此结束。 */
  onTransformEnd?: (objectId: string) => void;
}
