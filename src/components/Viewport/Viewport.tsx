import { useCallback, useEffect, useRef, useState } from 'react';
import { Axis3D, Grid3x3, RotateCcw, Scan } from 'lucide-react';
import {
  registerViewportEngine,
  unregisterViewportEngine,
  ViewportEngine,
  type RendererFactory,
  type ViewportStats,
} from '../../engines/renderer';
import { viewportController } from '../../modules/viewport/viewportController';
import { useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import './Viewport.css';

export interface ViewportProps {
  /** 注入渲染表面工厂，测试用替身替换真实 WebGL 上下文。 */
  createRenderer?: RendererFactory;
}

type ViewportStatus = 'initializing' | 'ready' | 'error';

function formatCoordinate(values: [number, number, number]): string {
  return values.map((value) => value.toFixed(1)).join(', ');
}

/**
 * 三维视口组件。
 *
 * 只负责 React 生命周期与界面集成：创建引擎、挂载画布、展示状态。
 * 所有三维逻辑都位于 engines/renderer，本组件不直接操作 Scene。
 */
export function Viewport({ createRenderer }: ViewportProps) {
  const theme = useUiStore((state) => state.theme);
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);
  const setCameraPosition = useUiStore((state) => state.setCameraPosition);
  // 文档中的模型对象是视口显示内容的唯一来源。
  const objects = useDocumentStore((state) => state.document.objects);

  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ViewportEngine | null>(null);
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const themeRef = useRef(theme);
  themeRef.current = theme;

  const [status, setStatus] = useState<ViewportStatus>('initializing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [stats, setStats] = useState<ViewportStats | null>(null);
  const [gridVisible, setGridVisible] = useState(true);
  const [axesVisible, setAxesVisible] = useState(true);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return undefined;
    }

    let engine: ViewportEngine;
    try {
      engine = new ViewportEngine({
        container,
        theme: themeRef.current,
        createRenderer,
        onStats: (next) => {
          setStats(next);
          setCameraPosition(next.camera.position);
        },
        onError: (error) => {
          setStatus('error');
          setErrorMessage(error.message);
        },
      });
    } catch (error) {
      setStatus('error');
      setErrorMessage(error instanceof Error ? error.message : String(error));
      return undefined;
    }

    engineRef.current = engine;
    registerViewportEngine(engine);
    // 引擎可能晚于文档建立，这里补一次同步。
    engine.syncModel(objectsRef.current);

    if (engine.ready) {
      setStatus('ready');
    } else {
      setStatus('error');
      setErrorMessage(engine.error?.message ?? '当前环境不支持 WebGL');
    }

    return () => {
      unregisterViewportEngine(engine);
      engine.dispose();
      engineRef.current = null;
      setCameraPosition(null);
    };
  }, [createRenderer, setCameraPosition]);

  useEffect(() => {
    engineRef.current?.setTheme(theme);
  }, [theme]);

  // 文档变化时同步三维场景：新增、删除、参数与显隐都在这里生效。
  useEffect(() => {
    engineRef.current?.syncModel(objects);
  }, [objects]);

  const handleResetView = useCallback(() => {
    if (viewportController.resetView()) {
      setStatusMessage('视角已重置', 'success');
    } else {
      setStatusMessage('视口尚未就绪，无法重置视角', 'warning');
    }
  }, [setStatusMessage]);

  const handleFitModel = useCallback(() => {
    if (viewportController.fitModel()) {
      setStatusMessage('视图已适配模型', 'success');
    } else {
      setStatusMessage('视口尚未就绪，无法适配模型', 'warning');
    }
  }, [setStatusMessage]);

  const handleToggleGrid = useCallback(() => {
    const result = viewportController.toggleGrid();
    if (!result.ok) {
      setStatusMessage('视口尚未就绪，无法切换网格', 'warning');
      return;
    }
    setGridVisible(result.visible);
    setStatusMessage(result.visible ? '已显示网格辅助线' : '已隐藏网格辅助线', 'success');
  }, [setStatusMessage]);

  const handleToggleAxes = useCallback(() => {
    const result = viewportController.toggleAxes();
    if (!result.ok) {
      setStatusMessage('视口尚未就绪，无法切换坐标轴', 'warning');
      return;
    }
    setAxesVisible(result.visible);
    setStatusMessage(result.visible ? '已显示坐标轴' : '已隐藏坐标轴', 'success');
  }, [setStatusMessage]);

  return (
    <section className="em-viewport" data-testid="viewport" aria-label="三维视口">
      <div className="em-viewport__stage" ref={containerRef} data-testid="viewport-stage" />

      {status === 'error' ? (
        <div className="em-viewport__error" role="alert" data-testid="viewport-error">
          <p className="em-viewport__error-title">三维视口初始化失败</p>
          <p className="em-viewport__error-desc">{errorMessage}</p>
          <p className="em-viewport__error-hint">
            请确认显卡驱动可用，并在支持 WebGL 的环境中重新启动应用。
          </p>
        </div>
      ) : null}

      <div className="em-viewport__overlay em-viewport__overlay--top-left">
        <span className="em-badge" data-testid="viewport-engine-badge">
          Three.js 场景
        </span>
        <span className="em-badge">
          {status === 'ready' ? (stats ? `${stats.fps} FPS` : '渲染中') : '初始化中'}
        </span>
      </div>

      <div className="em-viewport__overlay em-viewport__overlay--top-right">
        <div className="em-viewport__actions">
          <button
            type="button"
            className="em-viewport__action"
            onClick={handleResetView}
            disabled={status !== 'ready'}
            data-testid="viewport-reset-view"
          >
            <RotateCcw size={12} strokeWidth={1.8} />
            重置视角
          </button>
          <button
            type="button"
            className="em-viewport__action"
            onClick={handleFitModel}
            disabled={status !== 'ready'}
            data-testid="viewport-fit-model"
          >
            <Scan size={12} strokeWidth={1.8} />
            适配模型
          </button>
          <button
            type="button"
            className="em-viewport__action"
            aria-pressed={gridVisible}
            onClick={handleToggleGrid}
            disabled={status !== 'ready'}
            data-testid="viewport-toggle-grid"
          >
            <Grid3x3 size={12} strokeWidth={1.8} />
            网格
          </button>
          <button
            type="button"
            className="em-viewport__action"
            aria-pressed={axesVisible}
            onClick={handleToggleAxes}
            disabled={status !== 'ready'}
            data-testid="viewport-toggle-axes"
          >
            <Axis3D size={12} strokeWidth={1.8} />
            坐标轴
          </button>
        </div>
      </div>

      <div className="em-viewport__overlay em-viewport__overlay--bottom-left">
        <span className="em-viewport__hud">左键旋转 · 中键/右键平移 · 滚轮缩放</span>
      </div>

      <div className="em-viewport__overlay em-viewport__overlay--bottom-right">
        <span className="em-viewport__hud" data-testid="viewport-camera">
          {stats ? `相机 ${formatCoordinate(stats.camera.position)}` : '相机 —'}
        </span>
        <span className="em-viewport__hud" data-testid="viewport-stats">
          {stats
            ? `绘制 ${stats.drawCalls} · 三角面 ${stats.triangles} · 距离 ${stats.camera.distance.toFixed(1)} mm`
            : '绘制 —'}
        </span>
      </div>
    </section>
  );
}
