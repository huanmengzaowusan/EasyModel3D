import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { disposeObjectTree } from './dispose';
import { computeFitPose, DEFAULT_VIEW_DIRECTION } from './fitCamera';
import { ModelLayer } from './modelLayer';
import { pickObjectId, toNormalizedPointer } from './picking';
import {
  createAxes,
  createCamera,
  createGrid,
  createLights,
  createScene,
  DEFAULT_CAMERA_POSITION,
  DEFAULT_CAMERA_TARGET,
} from './sceneSetup';
import { VIEWPORT_PALETTES, type ViewportPalette } from './theme';
import type { ModelObject, Transform3D } from '../../core/types/document';
import type {
  CameraInfo,
  RendererFactory,
  RendererSurface,
  TransformMode,
  ViewportEngineOptions,
  ViewportStats,
  ViewportThemeName,
} from './types';

const STATS_INTERVAL_MS = 500;
const MAX_PIXEL_RATIO = 2;

/** 判定「点击」而非「拖动」的最大位移平方（像素²）。 */
const CLICK_THRESHOLD_SQUARED = 25;

/** 悬停拾取的最小间隔（毫秒），避免高频射线求交。 */
const HOVER_PICK_INTERVAL_MS = 60;

/** 用真实 WebGLRenderer 实现渲染表面接口。 */
class WebGLRendererSurface implements RendererSurface {
  readonly domElement: HTMLCanvasElement;

  private readonly renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.domElement = renderer.domElement;
  }

  setSize(width: number, height: number, updateStyle = true): void {
    this.renderer.setSize(width, height, updateStyle);
  }

  setPixelRatio(ratio: number): void {
    this.renderer.setPixelRatio(ratio);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.render(scene, camera);
  }

  getRenderInfo(): { calls: number; triangles: number } {
    const info = this.renderer.info.render;
    return { calls: info.calls, triangles: info.triangles };
  }

  dispose(): void {
    this.renderer.dispose();
  }
}

/** 默认渲染表面工厂：创建带抗锯齿的 WebGL 渲染器。 */
export const createWebGLRenderer: RendererFactory = () => {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = false;
  return new WebGLRendererSurface(renderer);
};

/**
 * 三维视口引擎。
 *
 * 职责边界：
 * - 拥有场景、相机、控制器与渲染循环的生命周期；
 * - 负责鼠标拾取与变换手柄，把结果通过回调交给上层写入文档；
 * - 不感知 React，也不感知工程文档，只负责三维显示。
 * React 组件仅负责挂载、卸载与界面集成。
 */
export class ViewportEngine {
  readonly scene: THREE.Scene;

  readonly camera: THREE.PerspectiveCamera;

  /** 模型内容根节点，阶段 3 起真实模型对象挂在这里。 */
  readonly contentRoot: THREE.Group;

  /** 初始化失败时的错误信息（WebGL 不可用等），正常情况下为 null。 */
  readonly error: Error | null;

  private readonly container: HTMLElement;

  private readonly onStats: ((stats: ViewportStats) => void) | undefined;

  private readonly onPick: ((objectId: string | null) => void) | undefined;

  private readonly onHover: ((objectId: string | null) => void) | undefined;

  private readonly onTransformChange:
    ((objectId: string, transform: Transform3D) => void) | undefined;

  private readonly onTransformStart: ((objectId: string) => void) | undefined;

  private readonly onTransformEnd: ((objectId: string) => void) | undefined;

  private controls: OrbitControls | null;

  private readonly axes: THREE.AxesHelper;

  private readonly modelLayer: ModelLayer;

  private renderer: RendererSurface | null = null;

  private palette: ViewportPalette;

  private grid: THREE.GridHelper;

  private frameHandle: number | null = null;

  private resizeObserver: ResizeObserver | null = null;

  private disposed = false;

  private frameCount = 0;

  private lastStatsAt = 0;

  private gridVisible = true;

  private axesVisible = true;

  /** 拾取用射线投射器，悬停时复用。 */
  private readonly raycaster = new THREE.Raycaster();

  /** 指针按下位置，用于区分点击与拖动。 */
  private pointerDownAt: { x: number; y: number; button: number } | null = null;

  /** 变换手柄控制器。 */
  private transformControls: TransformControls | null = null;

  /** 变换手柄在场景中的辅助对象。 */
  private transformHelper: THREE.Object3D | null = null;

  /** 当前选中对象 ID。 */
  private selectedObjectId: string | null = null;

  /** 当前悬停对象 ID。 */
  private hoveredObjectId: string | null = null;

  /** 当前变换工具模式。 */
  private transformMode: TransformMode = 'off';

  private lastHoverPickAt = 0;

  constructor(options: ViewportEngineOptions) {
    this.container = options.container;
    this.onStats = options.onStats;
    this.onPick = options.onPick;
    this.onHover = options.onHover;
    this.onTransformChange = options.onTransformChange;
    this.onTransformStart = options.onTransformStart;
    this.onTransformEnd = options.onTransformEnd;
    this.palette = VIEWPORT_PALETTES[options.theme ?? 'dark'];

    this.scene = createScene(this.palette);
    this.camera = createCamera(this.readAspect());
    this.contentRoot = new THREE.Group();
    this.contentRoot.name = 'em3d-content';
    this.scene.add(this.contentRoot);
    this.scene.add(createLights());

    this.grid = createGrid(this.palette);
    this.scene.add(this.grid);

    this.axes = createAxes();
    this.scene.add(this.axes);

    // 模型图层：把文档中的模型对象渲染到 contentRoot。
    this.modelLayer = new ModelLayer(this.contentRoot, this.palette, options.meshProvider);

    let error: Error | null = null;
    const factory = options.createRenderer ?? createWebGLRenderer;
    try {
      const surface = factory(this.container);
      surface.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
      surface.domElement.classList.add('em-viewport__canvas');
      this.container.appendChild(surface.domElement);
      this.renderer = surface;
    } catch (cause) {
      error = cause instanceof Error ? cause : new Error(String(cause));
    }
    this.error = error;

    this.controls = this.renderer ? this.createControls() : null;

    if (this.renderer) {
      this.createTransformControls();
      this.attachPointerHandlers(this.renderer.domElement);
    }

    this.observeResize();
    this.handleResize();

    if (this.renderer) {
      this.start();
    }

    if (error) {
      options.onError?.(error);
    }
  }

  /** 引擎是否具备真实渲染能力。 */
  get ready(): boolean {
    return this.renderer !== null;
  }

  private createControls(): OrbitControls | null {
    try {
      const controls = new OrbitControls(this.camera, this.renderer!.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.screenSpacePanning = true;
      controls.minDistance = 5;
      controls.maxDistance = 5000;
      // 左键拖动旋转，中键与右键平移；
      // 左键「点击」（未拖动）用于拾取选择对象，两者不冲突。
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.PAN,
      };
      controls.target.copy(DEFAULT_CAMERA_TARGET);
      controls.update();
      return controls;
    } catch (cause) {
      console.warn('[EasyModel 3D] 轨道控制器初始化失败：', cause);
      return null;
    }
  }

  /**
   * 创建变换手柄控制器。
   *
   * three 自 r169 起 TransformControls 不再是 Object3D，
   * 必须通过 getHelper() 取得可加入场景的辅助对象。
   */
  private createTransformControls(): void {
    try {
      const controls = new TransformControls(this.camera, this.renderer!.domElement);
      const helper = controls.getHelper();
      this.scene.add(helper);

      controls.addEventListener('dragging-changed', (event) => {
        const dragging = (event as unknown as { value: boolean }).value;
        // 拖动变换手柄时禁用轨道控制器，避免相机同时转动。
        if (this.controls) {
          this.controls.enabled = !dragging;
        }
      });

      controls.addEventListener('objectChange', () => {
        this.emitTransformChange();
      });

      // 拖拽开始与结束用于划分「一次连续操作」：
      // 同一次拖拽中的多次回写会合并为一条历史记录。
      controls.addEventListener('mouseDown', () => {
        const objectId = this.selectedObjectId;
        if (objectId) {
          this.onTransformStart?.(objectId);
        }
      });

      controls.addEventListener('mouseUp', () => {
        const objectId = this.selectedObjectId;
        if (objectId) {
          this.onTransformEnd?.(objectId);
        }
      });

      this.transformControls = controls;
      this.transformHelper = helper;
    } catch (cause) {
      console.warn('[EasyModel 3D] 变换控制器初始化失败：', cause);
      this.transformControls = null;
      this.transformHelper = null;
    }
  }

  private attachPointerHandlers(element: HTMLElement): void {
    element.addEventListener('pointerdown', this.handlePointerDown);
    element.addEventListener('pointerup', this.handlePointerUp);
    element.addEventListener('pointermove', this.handlePointerMove);
    element.addEventListener('pointerleave', this.handlePointerLeave);
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.pointerDownAt = { x: event.clientX, y: event.clientY, button: event.button };
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const down = this.pointerDownAt;
    this.pointerDownAt = null;
    if (!down || down.button !== 0 || event.button !== 0) {
      return;
    }
    // 变换手柄正在拖动时不触发拾取，避免误改选中状态。
    if (this.transformControls?.dragging) {
      return;
    }
    const dx = event.clientX - down.x;
    const dy = event.clientY - down.y;
    // 位移超过阈值说明是拖动旋转视角，不作为点击选择。
    if (dx * dx + dy * dy > CLICK_THRESHOLD_SQUARED) {
      return;
    }
    this.onPick?.(this.pickAt(event.clientX, event.clientY));
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (this.pointerDownAt || this.transformControls?.dragging) {
      return;
    }
    const now = performance.now();
    if (now - this.lastHoverPickAt < HOVER_PICK_INTERVAL_MS) {
      return;
    }
    this.lastHoverPickAt = now;
    const objectId = this.pickAt(event.clientX, event.clientY);
    if (objectId === this.hoveredObjectId) {
      return;
    }
    this.hoveredObjectId = objectId;
    this.onHover?.(objectId);
  };

  private readonly handlePointerLeave = (): void => {
    this.pointerDownAt = null;
    if (this.hoveredObjectId === null) {
      return;
    }
    this.hoveredObjectId = null;
    this.onHover?.(null);
  };

  /** 在屏幕坐标处拾取模型对象 ID；未命中返回 null。 */
  private pickAt(clientX: number, clientY: number): string | null {
    if (!this.renderer) {
      return null;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = toNormalizedPointer(clientX, clientY, {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    });
    if (!pointer) {
      return null;
    }
    // 射线求交依赖最新的世界矩阵，这里显式刷新，避免与渲染循环的时序耦合。
    this.camera.updateMatrixWorld();
    this.contentRoot.updateMatrixWorld(true);
    return pickObjectId(this.camera, pointer, this.modelLayer.getPickableMeshes(), this.raycaster);
  }

  /** 把变换手柄当前的位姿写回文档。 */
  private emitTransformChange(): void {
    const controls = this.transformControls;
    const objectId = this.selectedObjectId;
    if (!controls || !objectId) {
      return;
    }
    const target = controls.object;
    if (!target) {
      return;
    }
    this.onTransformChange?.(objectId, {
      position: [target.position.x, target.position.y, target.position.z],
      rotation: [
        THREE.MathUtils.radToDeg(target.rotation.x),
        THREE.MathUtils.radToDeg(target.rotation.y),
        THREE.MathUtils.radToDeg(target.rotation.z),
      ],
      scale: [target.scale.x, target.scale.y, target.scale.z],
    });
  }

  /**
   * 设置选中对象。
   *
   * 选中状态只影响显示与变换手柄，不修改工程文档；
   * 文档由上层服务写入后再通过 syncModel 回流。
   */
  setSelectedObject(objectId: string | null): void {
    if (this.selectedObjectId === objectId) {
      return;
    }
    this.selectedObjectId = objectId;
    this.modelLayer.setSelected(objectId);
    this.refreshTransformAttachment();
  }

  /** 当前选中对象 ID。 */
  getSelectedObject(): string | null {
    return this.selectedObjectId;
  }

  /** 设置悬停对象，用于高亮提示。 */
  setHoveredObject(objectId: string | null): void {
    this.hoveredObjectId = objectId;
    this.modelLayer.setHovered(objectId);
  }

  /** 设置变换工具模式；off 表示隐藏手柄。 */
  setTransformMode(mode: TransformMode): void {
    this.transformMode = mode;
    const controls = this.transformControls;
    if (!controls) {
      return;
    }
    if (mode === 'off') {
      controls.detach();
      return;
    }
    controls.setMode(mode);
    this.refreshTransformAttachment();
  }

  /** 当前变换工具模式。 */
  getTransformMode(): TransformMode {
    return this.transformMode;
  }

  /** 让变换手柄跟随当前选中对象；对象已删除时自动解除绑定。 */
  private refreshTransformAttachment(): void {
    const controls = this.transformControls;
    if (!controls) {
      return;
    }
    if (!this.selectedObjectId || this.transformMode === 'off') {
      controls.detach();
      return;
    }
    const mesh = this.modelLayer.getMesh(this.selectedObjectId);
    if (!mesh) {
      controls.detach();
      return;
    }
    if (controls.object !== mesh) {
      controls.attach(mesh);
    }
  }

  private readAspect(): number {
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    return width / height;
  }

  private observeResize(): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.handleResize();
      });
      this.resizeObserver.observe(this.container);
    } else {
      window.addEventListener('resize', this.handleResize);
    }
  }

  private readonly handleResize = (): void => {
    if (this.disposed) {
      return;
    }
    const width = Math.max(1, Math.floor(this.container.clientWidth || 1));
    const height = Math.max(1, Math.floor(this.container.clientHeight || 1));

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer?.setSize(width, height, false);
    this.renderer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO));
  };

  private start(): void {
    this.lastStatsAt = performance.now();
    const tick = (): void => {
      if (this.disposed) {
        return;
      }
      this.frameHandle = requestAnimationFrame(tick);
      this.controls?.update();
      this.renderer?.render(this.scene, this.camera);
      this.frameCount += 1;
      this.updateStats(performance.now());
    };
    this.frameHandle = requestAnimationFrame(tick);
  }

  private updateStats(now: number): void {
    if (!this.onStats) {
      return;
    }
    const elapsed = now - this.lastStatsAt;
    if (elapsed < STATS_INTERVAL_MS) {
      return;
    }
    const fps = Math.round((this.frameCount * 1000) / elapsed);
    this.frameCount = 0;
    this.lastStatsAt = now;

    const info = this.renderer?.getRenderInfo?.();
    this.onStats({
      fps,
      drawCalls: info?.calls ?? 0,
      triangles: info?.triangles ?? 0,
      camera: this.getCameraInfo(),
    });
  }

  /** 当前相机姿态快照。 */
  getCameraInfo(): CameraInfo {
    const target = this.currentTarget();
    return {
      position: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      target: [target.x, target.y, target.z],
      distance: this.camera.position.distanceTo(target),
    };
  }

  private currentTarget(): THREE.Vector3 {
    return this.controls ? this.controls.target : DEFAULT_CAMERA_TARGET;
  }

  /**
   * 恢复默认视角。
   *
   * 有模型内容时使用标准观察方向并自动框住内容，
   * 避免模型被创建在原点之外时重置后「看不到任何东西」。
   */
  resetView(): void {
    if (this.disposed) {
      return;
    }

    const box = new THREE.Box3().setFromObject(this.contentRoot);
    const hasContent = !box.isEmpty();

    if (hasContent) {
      const pose = computeFitPose(box, this.camera, DEFAULT_VIEW_DIRECTION);
      this.camera.position.copy(pose.position);
    } else {
      this.camera.position.copy(DEFAULT_CAMERA_POSITION);
    }
    this.camera.up.set(0, 1, 0);

    const target = hasContent
      ? new THREE.Vector3().set(
          (box.min.x + box.max.x) / 2,
          (box.min.y + box.max.y) / 2,
          (box.min.z + box.max.z) / 2,
        )
      : DEFAULT_CAMERA_TARGET;

    if (this.controls) {
      this.controls.target.copy(target);
      this.controls.update();
    } else {
      this.camera.lookAt(target);
    }
  }

  /** 缩放视图，使模型内容完整可见。 */
  fitToContent(): void {
    if (this.disposed) {
      return;
    }
    const box = new THREE.Box3().setFromObject(this.contentRoot);
    if (box.isEmpty()) {
      box.setFromCenterAndSize(new THREE.Vector3(0, 0, 0), new THREE.Vector3(100, 100, 100));
    }

    const currentDirection = this.camera.position.clone().sub(this.currentTarget());
    const pose = computeFitPose(box, this.camera, currentDirection);
    this.camera.position.copy(pose.position);
    if (this.controls) {
      this.controls.target.copy(pose.target);
      this.controls.update();
    } else {
      this.camera.lookAt(pose.target);
    }
  }

  /**
   * 同步工程文档中的模型对象到三维场景。
   *
   * 文档是唯一数据源：视口不保存业务状态，只按对象列表增量重建显示网格。
   */
  syncModel(objects: ModelObject[]): void {
    if (this.disposed) {
      return;
    }
    this.modelLayer.reconcile(objects);
    this.refreshTransformAttachment();
  }

  /**
   * 设置某对象的结果云图覆盖层（阶段 11）。
   *
   * 传入 null 清除覆盖层；几何体由模型图层负责释放。
   */
  setResultOverlay(objectId: string, geometry: THREE.BufferGeometry | null): void {
    if (this.disposed) {
      return;
    }
    this.modelLayer.setResultOverlay(objectId, geometry);
  }

  /** 查询某对象是否正在显示结果云图。 */
  hasResultOverlay(objectId: string): boolean {
    return this.modelLayer.hasResultOverlay(objectId);
  }

  /** 当前已显示的模型对象数量。 */
  get modelCount(): number {
    return this.modelLayer.count;
  }

  setGridVisible(visible: boolean): void {
    this.gridVisible = visible;
    this.grid.visible = visible;
  }

  isGridVisible(): boolean {
    return this.gridVisible;
  }

  toggleGrid(): boolean {
    this.setGridVisible(!this.gridVisible);
    return this.gridVisible;
  }

  setAxesVisible(visible: boolean): void {
    this.axesVisible = visible;
    this.axes.visible = visible;
  }

  isAxesVisible(): boolean {
    return this.axesVisible;
  }

  toggleAxes(): boolean {
    this.setAxesVisible(!this.axesVisible);
    return this.axesVisible;
  }

  /** 切换视口配色（跟随界面明暗主题）。 */
  setTheme(theme: ViewportThemeName): void {
    if (this.disposed) {
      return;
    }
    this.palette = VIEWPORT_PALETTES[theme];
    this.scene.background = new THREE.Color(this.palette.background);

    this.grid.dispose();
    this.scene.remove(this.grid);
    this.grid = createGrid(this.palette);
    this.grid.visible = this.gridVisible;
    this.scene.add(this.grid);

    this.modelLayer.setTheme(this.palette);
  }

  /**
   * 释放全部资源：渲染循环、事件监听、控制器、几何体、材质与渲染器。
   * 重复调用是安全的。
   */
  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;

    if (this.frameHandle !== null) {
      cancelAnimationFrame(this.frameHandle);
      this.frameHandle = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    window.removeEventListener('resize', this.handleResize);

    if (this.renderer) {
      const element = this.renderer.domElement;
      element.removeEventListener('pointerdown', this.handlePointerDown);
      element.removeEventListener('pointerup', this.handlePointerUp);
      element.removeEventListener('pointermove', this.handlePointerMove);
      element.removeEventListener('pointerleave', this.handlePointerLeave);
    }

    this.controls?.dispose();
    this.controls = null;

    this.transformControls?.dispose();
    this.transformControls = null;
    if (this.transformHelper) {
      this.scene.remove(this.transformHelper);
      this.transformHelper = null;
    }

    this.modelLayer.dispose();
    disposeObjectTree(this.scene);
    this.scene.clear();

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }
  }
}
