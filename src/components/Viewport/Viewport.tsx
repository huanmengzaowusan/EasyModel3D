import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Axis3D,
  Grid3x3,
  Move,
  Rotate3D,
  RotateCcw,
  Scaling,
  Scan,
  type LucideIcon,
} from 'lucide-react';
import {
  registerViewportEngine,
  unregisterViewportEngine,
  ViewportEngine,
  type RendererFactory,
  type ViewportStats,
} from '../../engines/renderer';
import type { ModelObject, Transform3D } from '../../core/types/document';
import type { TransformMode } from '../../core/types/viewport';
import {
  RESULT_FIELD_LABELS,
  RESULT_FIELD_UNITS,
  resultFieldValues,
  valuesRange,
} from '../../core/simulation/resultModel';
import { buildLegendGradient } from '../../core/postprocess/colormap';
import { shapeService } from '../../modules/cad/shapeService';
import { selectionService } from '../../modules/selection/selectionService';
import { viewportController } from '../../modules/viewport/viewportController';
import { useDocumentStore } from '../../stores/documentStore';
import { useResultStore } from '../../stores/resultStore';
import { useUiStore } from '../../stores/uiStore';
import './Viewport.css';

export interface ViewportProps {
  /** 注入渲染表面工厂，测试用替身替换真实 WebGL 上下文。 */
  createRenderer?: RendererFactory;
}

type ViewportStatus = 'initializing' | 'ready' | 'error';

interface TransformTool {
  mode: TransformMode;
  label: string;
  icon: LucideIcon;
}

/** 变换工具按钮组，与 Three.js TransformControls 的模式一一对应。 */
const TRANSFORM_TOOLS: TransformTool[] = [
  { mode: 'translate', label: '移动', icon: Move },
  { mode: 'rotate', label: '旋转', icon: Rotate3D },
  { mode: 'scale', label: '缩放', icon: Scaling },
];

function formatCoordinate(values: [number, number, number]): string {
  return values.map((value) => value.toFixed(1)).join(', ');
}

/** 格式化图例端点数值（自动选择合适精度）。 */
function formatLegendValue(value: number): string {
  if (!Number.isFinite(value)) {
    return '—';
  }
  const absolute = Math.abs(value);
  if (absolute !== 0 && (absolute < 0.001 || absolute >= 100000)) {
    return value.toExponential(2);
  }
  return String(Number(value.toPrecision(4)));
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
  const transformMode = useUiStore((state) => state.transformMode);
  const setTransformMode = useUiStore((state) => state.setTransformMode);
  // 文档中的模型对象是视口显示内容的唯一来源。
  const objects = useDocumentStore((state) => state.document.objects);
  const selectedObjectId = useDocumentStore((state) => state.selectedObjectId);

  // 结果云图图例：跟随结果状态与云图开关。
  const resultData = useResultStore((state) => state.result);
  const resultField = useResultStore((state) => state.field);
  const resultOverlayVisible = useResultStore((state) => state.overlayVisible);
  const legend = useMemo(() => {
    if (!resultData || !resultOverlayVisible) {
      return null;
    }
    const values = resultFieldValues(resultData, resultField);
    const range = values ? valuesRange(values) : null;
    if (!range) {
      return null;
    }
    return {
      label: RESULT_FIELD_LABELS[resultField],
      unit: RESULT_FIELD_UNITS[resultField],
      min: range.min,
      max: range.max,
      gradient: buildLegendGradient(),
    };
  }, [resultData, resultField, resultOverlayVisible]);

  /**
   * 内核显示网格提供器：特征与实体的 B-rep 网格由形状服务给出。
   *
   * 渲染层不感知几何内核，网格的生成与缓存都在应用服务内完成；
   * 拿不到网格时返回 null，视口会保留上一帧显示内容。
   */
  const meshProvider = useCallback(
    (object: ModelObject, objects: ModelObject[]) => shapeService.getGeometry(object, objects),
    [],
  );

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

  /** 视口拾取：命中模型则选中，点击空白处清除选择。 */
  const handlePick = useCallback(
    (objectId: string | null) => {
      const result = selectionService.select(objectId);
      if (!result.ok) {
        setStatusMessage(result.errors.join('；'), 'warning');
      }
    },
    [setStatusMessage],
  );

  /** 变换手柄拖动：把新的位姿写回工程文档。 */
  const handleTransformChange = useCallback(
    (objectId: string, transform: Transform3D) => {
      const result = selectionService.updateTransformFromTool(transform, objectId);
      if (!result.ok) {
        setStatusMessage(result.errors.join('；'), 'warning');
      }
    },
    [setStatusMessage],
  );

  /** 变换手柄开始拖动：开启一次连续变换会话。 */
  const handleTransformStart = useCallback((objectId: string) => {
    selectionService.beginTransformSession(objectId);
  }, []);

  /** 变换手柄结束拖动：关闭会话，之后的变换独立成步。 */
  const handleTransformEnd = useCallback(() => {
    selectionService.endTransformSession();
  }, []);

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
        meshProvider,
        onStats: (next) => {
          setStats(next);
          setCameraPosition(next.camera.position);
        },
        onError: (error) => {
          setStatus('error');
          setErrorMessage(error.message);
        },
        onPick: handlePick,
        onTransformChange: handleTransformChange,
        onTransformStart: handleTransformStart,
        onTransformEnd: handleTransformEnd,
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
  }, [
    createRenderer,
    meshProvider,
    setCameraPosition,
    handlePick,
    handleTransformChange,
    handleTransformStart,
    handleTransformEnd,
  ]);

  useEffect(() => {
    engineRef.current?.setTheme(theme);
  }, [theme]);

  // 文档变化时同步三维场景：新增、删除、参数与显隐都在这里生效。
  // 必须早于选中同步执行，保证选中时显示网格已经存在。
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) {
      return undefined;
    }
    engine.syncModel(objects);
    // 内核网格是异步生成的（首次还要加载 wasm）：
    // 准备完成后再次同步，特征与实体才会出现在视口中。
    let cancelled = false;
    void shapeService.prepareGeometries(objects).then(() => {
      if (!cancelled) {
        engine.syncModel(objects);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [objects]);

  // 选中状态同步到视口：高亮显示并挂载变换手柄。
  useEffect(() => {
    engineRef.current?.setSelectedObject(selectedObjectId);
  }, [selectedObjectId]);

  // 变换工具模式同步到视口。
  useEffect(() => {
    engineRef.current?.setTransformMode(transformMode);
  }, [transformMode]);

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

  const handleTransformTool = useCallback(
    (mode: TransformMode) => {
      setTransformMode(transformMode === mode ? 'off' : mode);
    },
    [setTransformMode, transformMode],
  );

  const hasSelection = selectedObjectId !== null;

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
        <div className="em-viewport__actions em-viewport__actions--tools">
          {TRANSFORM_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const active = transformMode === tool.mode;
            return (
              <button
                key={tool.mode}
                type="button"
                className="em-viewport__action"
                aria-pressed={active}
                aria-label={tool.label + '工具'}
                title={hasSelection ? `${tool.label}工具` : '请先选中一个对象'}
                onClick={() => handleTransformTool(tool.mode)}
                disabled={status !== 'ready' || !hasSelection}
                data-testid={'viewport-transform-' + tool.mode}
              >
                <Icon size={12} strokeWidth={1.8} />
                {tool.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="em-viewport__overlay em-viewport__overlay--bottom-left">
        <span className="em-viewport__hud">左键点击选择 · 拖动旋转 · 中键/右键平移 · 滚轮缩放</span>
      </div>

      {legend ? (
        <div
          className="em-viewport__overlay em-viewport__overlay--legend"
          data-testid="viewport-legend"
        >
          <span className="em-viewport__legend-title">
            {legend.label}（{legend.unit}）
          </span>
          <div
            className="em-viewport__legend-bar"
            style={{ background: legend.gradient }}
            role="img"
            aria-label={`图例：${legend.label}，低值蓝、高值红`}
          />
          <div className="em-viewport__legend-range">
            <span data-testid="viewport-legend-min">{formatLegendValue(legend.min)}</span>
            <span data-testid="viewport-legend-max">{formatLegendValue(legend.max)}</span>
          </div>
        </div>
      ) : null}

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
