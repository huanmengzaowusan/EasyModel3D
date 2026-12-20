import { getViewportEngine } from '../../engines/renderer';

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
};
