import type { ViewportEngine } from './ViewportEngine';

let activeEngine: ViewportEngine | null = null;

/** 登记当前活动的视口引擎，供应用服务层调用视图操作。 */
export function registerViewportEngine(engine: ViewportEngine): void {
  activeEngine = engine;
}

/** 注销视口引擎；只有注销的仍是当前引擎时才清空，避免误清理。 */
export function unregisterViewportEngine(engine: ViewportEngine): void {
  if (activeEngine === engine) {
    activeEngine = null;
  }
}

/** 获取当前活动的视口引擎，视口未挂载时返回 null。 */
export function getViewportEngine(): ViewportEngine | null {
  return activeEngine;
}
