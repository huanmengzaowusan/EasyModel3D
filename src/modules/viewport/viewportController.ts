import type { BufferGeometry } from 'three';
import { getViewportEngine } from '../../engines/renderer';
import type { TransformMode } from '../../core/types/viewport';

/** 视图开关操作结果：ok 表示视口是否可用，visible 为操作后的可见状态。 */
export interface ViewportToggleResult {
  ok: boolean;
  visible: boolean;
}

/**
 * 视口应用服务。
 *
 * 界面层与命令层只通过它操作三维视口，不直接接触渲染引擎，
 * 保证「命令 → 服务 → 引擎」的调用链单向清晰。
 */
export const viewportController = {
  /** 视口是否已就绪（WebGL 可用且引擎已挂载）。 */
  isReady(): boolean {
    const engine = getViewportEngine();
    return engine !== null && engine.ready;
  },

  /** 重置为默认视角。 */
  resetView(): boolean {
    const engine = getViewportEngine();
    if (!engine || !engine.ready) {
      return false;
    }
    engine.resetView();
    return true;
  },

  /** 适配模型内容。 */
  fitModel(): boolean {
    const engine = getViewportEngine();
    if (!engine || !engine.ready) {
      return false;
    }
    engine.fitToContent();
    return true;
  },

  /** 切换网格辅助线显隐。 */
  toggleGrid(): ViewportToggleResult {
    const engine = getViewportEngine();
    if (!engine || !engine.ready) {
      return { ok: false, visible: false };
    }
    return { ok: true, visible: engine.toggleGrid() };
  },

  /** 切换坐标轴显隐。 */
  toggleAxes(): ViewportToggleResult {
    const engine = getViewportEngine();
    if (!engine || !engine.ready) {
      return { ok: false, visible: false };
    }
    return { ok: true, visible: engine.toggleAxes() };
  },

  /** 设置变换工具模式；视口未就绪时返回 false。 */
  setTransformMode(mode: TransformMode): boolean {
    const engine = getViewportEngine();
    if (!engine || !engine.ready) {
      return false;
    }
    engine.setTransformMode(mode);
    return true;
  },

  /** 当前变换工具模式；视口未就绪时为 off。 */
  getTransformMode(): TransformMode {
    return getViewportEngine()?.getTransformMode() ?? 'off';
  },

  /**
   * 设置结果云图覆盖层（阶段 11）。
   *
   * 视口未就绪时返回 false；几何体的释放由渲染层负责。
   */
  setResultOverlay(objectId: string, geometry: BufferGeometry | null): boolean {
    const engine = getViewportEngine();
    if (!engine || !engine.ready) {
      return false;
    }
    engine.setResultOverlay(objectId, geometry);
    return true;
  },

  /** 查询某对象是否正在显示结果云图。 */
  hasResultOverlay(objectId: string): boolean {
    const engine = getViewportEngine();
    return engine ? engine.hasResultOverlay(objectId) : false;
  },
};
