import { Box } from 'lucide-react';
import './Viewport.css';

/**
 * 三维视口容器。
 * 阶段 1 仅提供布局与占位说明；Three.js 场景在阶段 2 接入 engines/renderer。
 */
export function Viewport() {
  return (
    <section className="em-viewport" data-testid="viewport" aria-label="三维视口">
      <div className="em-viewport__stage">
        <div className="em-viewport__placeholder">
          <Box size={34} strokeWidth={1.25} />
          <p className="em-viewport__placeholder-title">三维视口</p>
          <p className="em-viewport__placeholder-desc">
            阶段 1 已完成视口容器与布局。
            <br />
            Three.js 场景、相机控制、网格与坐标轴将在阶段 2 接入。
          </p>
        </div>
      </div>
      <div className="em-viewport__overlay em-viewport__overlay--top-left">
        <span className="em-badge">三维引擎未接入</span>
      </div>
      <div className="em-viewport__overlay em-viewport__overlay--bottom-left">
        <span className="em-muted">左键选择 · 中键平移 · 滚轮缩放（阶段 2 生效）</span>
      </div>
    </section>
  );
}
