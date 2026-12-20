/**
 * 草图编辑器（二维）。
 *
 * 职责边界：
 * - 只负责二维绘制与约束编辑的界面交互；
 * - 几何数据统一存放于工程文档中的草图对象，编辑器只持有草稿；
 * - 提交时通过 cadService 走可撤销命令，界面不直接写文档；
 * - 草图求解使用核心领域层的 Levenberg–Marquardt 求解器。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Circle as CircleIcon,
  MousePointer2,
  Pencil,
  Ruler,
  Square,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  buildSketchViewBox,
  clientToSketchPoint,
  computeSketchBounds,
  createConstraintDraft,
  listSketchPoints,
} from '../../core/sketch/view';
import { solveSketch } from '../../core/sketch/solver';
import {
  SKETCH_CONSTRAINT_LABELS,
  SKETCH_ENTITY_LABELS,
  cloneSketch,
  createEmptySketch,
  createSketchEntityId,
  type SketchConstraintKind,
  type SketchData,
  type SketchEntity,
  type SketchPlane,
  type SketchPoint,
} from '../../core/sketch/types';
import { cadService } from '../../modules/cad/cadService';
import { useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import './SketchEditor.css';

/** 编辑器工具。 */
type SketchTool = 'select' | 'line' | 'rectangle' | 'circle';

interface ToolButton {
  id: SketchTool;
  label: string;
  icon: LucideIcon;
}

const TOOLS: ToolButton[] = [
  { id: 'select', label: '选择', icon: MousePointer2 },
  { id: 'line', label: '直线', icon: Pencil },
  { id: 'rectangle', label: '矩形', icon: Square },
  { id: 'circle', label: '圆', icon: CircleIcon },
];

/** 约束按钮：按所需选择对象分组展示。 */
const CONSTRAINT_BUTTONS: Array<{
  kind: SketchConstraintKind;
  hint: string;
  needsValue: boolean;
}> = [
  { kind: 'coincident', hint: '选中两个点', needsValue: false },
  { kind: 'horizontal', hint: '选中一条直线', needsValue: false },
  { kind: 'vertical', hint: '选中一条直线', needsValue: false },
  { kind: 'parallel', hint: '选中两条直线', needsValue: false },
  { kind: 'perpendicular', hint: '选中两条直线', needsValue: false },
  { kind: 'equal', hint: '选中两个圆', needsValue: false },
  { kind: 'fix', hint: '选中一个点', needsValue: false },
  { kind: 'distance', hint: '选中两个点', needsValue: true },
  { kind: 'radius', hint: '选中一个圆', needsValue: true },
  { kind: 'diameter', hint: '选中一个圆', needsValue: true },
  { kind: 'angle', hint: '选中两条直线', needsValue: true },
  { kind: 'pointOnEntity', hint: '选中一个点与一个圆', needsValue: false },
];

const PLANES: SketchPlane[] = ['xy', 'xz', 'yz'];

export function SketchEditor() {
  const objectId = useUiStore((state) => state.sketchEditorObjectId);
  const closeSketchEditor = useUiStore((state) => state.closeSketchEditor);
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);
  const objects = useDocumentStore((state) => state.document.objects);

  // 只接受草图对象：其它类型的 ID 视为没有可编辑的草图。
  const object = useMemo(() => {
    const found = objects.find((item) => item.id === objectId);
    return found && found.kind === 'sketch' ? found : null;
  }, [objects, objectId]);

  const [draft, setDraft] = useState<SketchData>(() => createEmptySketch());
  const [loadedObjectId, setLoadedObjectId] = useState<string | null>(null);
  const [tool, setTool] = useState<SketchTool>('select');
  const [pending, setPending] = useState<SketchPoint | null>(null);
  const [selectedEntities, setSelectedEntities] = useState<string[]>([]);
  const [selectedPoints, setSelectedPoints] = useState<string[]>([]);
  const [constraintValue, setConstraintValue] = useState('');
  const [solveSummary, setSolveSummary] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);

  // 打开编辑器时载入草图对象的内容作为草稿。
  useEffect(() => {
    if (!object || loadedObjectId === object.id) {
      return;
    }
    setDraft(cloneSketch(object.sketch));
    setLoadedObjectId(object.id);
    setTool('select');
    setPending(null);
    setSelectedEntities([]);
    setSelectedPoints([]);
    setSolveSummary(null);
  }, [object, loadedObjectId]);

  // Escape 关闭编辑器。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        closeSketchEditor();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [closeSketchEditor]);

  const viewBox = useMemo(() => buildSketchViewBox(computeSketchBounds(draft)), [draft]);
  const pointHandles = useMemo(() => listSketchPoints(draft), [draft]);

  const toSketchPoint = useCallback(
    (event: { clientX: number; clientY: number }): SketchPoint => {
      const svg = svgRef.current;
      if (!svg) {
        return { x: 0, y: 0 };
      }
      const rect = svg.getBoundingClientRect();
      return clientToSketchPoint(event.clientX, event.clientY, rect, viewBox);
    },
    [viewBox],
  );

  const handleCanvasMouseDown = useCallback(
    (event: React.MouseEvent<SVGSVGElement>) => {
      if (tool === 'select') {
        setSelectedEntities([]);
        setSelectedPoints([]);
        return;
      }
      const point = toSketchPoint(event);

      if (tool === 'line') {
        if (!pending) {
          setPending(point);
          return;
        }
        const entity: SketchEntity = {
          id: createSketchEntityId('line'),
          kind: 'line',
          start: pending,
          end: point,
        };
        setDraft((current) => ({ ...current, entities: [...current.entities, entity] }));
        setPending(null);
        return;
      }

      if (tool === 'rectangle') {
        if (!pending) {
          setPending(point);
          return;
        }
        const width = Math.abs(point.x - pending.x);
        const height = Math.abs(point.y - pending.y);
        if (width < 1e-6 || height < 1e-6) {
          setPending(null);
          setStatusMessage('矩形的宽和高不能为零', 'warning');
          return;
        }
        const entity: SketchEntity = {
          id: createSketchEntityId('rectangle'),
          kind: 'rectangle',
          corner: {
            x: Math.min(pending.x, point.x),
            y: Math.min(pending.y, point.y),
          },
          width,
          height,
        };
        setDraft((current) => ({ ...current, entities: [...current.entities, entity] }));
        setPending(null);
        return;
      }

      // 圆：第一次点击定圆心，第二次点击定半径。
      if (!pending) {
        setPending(point);
        return;
      }
      const radius = Math.hypot(point.x - pending.x, point.y - pending.y);
      if (radius < 1e-6) {
        setPending(null);
        setStatusMessage('圆的半径不能为零', 'warning');
        return;
      }
      const entity: SketchEntity = {
        id: createSketchEntityId('circle'),
        kind: 'circle',
        center: pending,
        radius,
      };
      setDraft((current) => ({ ...current, entities: [...current.entities, entity] }));
      setPending(null);
    },
    [pending, setStatusMessage, toSketchPoint, tool],
  );

  const handleEntityMouseDown = useCallback(
    (event: React.MouseEvent<Element>, entityId: string) => {
      event.stopPropagation();
      if (tool !== 'select') {
        return;
      }
      setSelectedPoints([]);
      if (event.ctrlKey) {
        setSelectedEntities((current) =>
          current.includes(entityId)
            ? current.filter((id) => id !== entityId)
            : [...current, entityId],
        );
        return;
      }
      setSelectedEntities([entityId]);
    },
    [tool],
  );

  const handlePointMouseDown = useCallback(
    (event: React.MouseEvent<Element>, ref: string) => {
      event.stopPropagation();
      if (tool !== 'select') {
        return;
      }
      setSelectedEntities([]);
      if (event.ctrlKey) {
        setSelectedPoints((current) =>
          current.includes(ref) ? current.filter((item) => item !== ref) : [...current, ref],
        );
        return;
      }
      setSelectedPoints([ref]);
    },
    [tool],
  );

  const handleAddConstraint = useCallback(
    (kind: SketchConstraintKind, needsValue: boolean) => {
      const parsed = Number(constraintValue);
      const value = Number.isFinite(parsed) && constraintValue.trim() !== '' ? parsed : undefined;
      const result = createConstraintDraft(
        draft,
        kind,
        selectedEntities,
        selectedPoints,
        needsValue ? value : undefined,
      );
      if (!result.ok) {
        setStatusMessage(result.error, 'warning');
        return;
      }
      setDraft((current) => ({
        ...current,
        constraints: [...current.constraints, result.constraint],
      }));
      setConstraintValue('');
      setStatusMessage(`已添加「${SKETCH_CONSTRAINT_LABELS[kind]}」约束`, 'success');
    },
    [constraintValue, draft, selectedEntities, selectedPoints, setStatusMessage],
  );

  const handleDeleteConstraint = useCallback((constraintId: string) => {
    setDraft((current) => ({
      ...current,
      constraints: current.constraints.filter((constraint) => constraint.id !== constraintId),
    }));
  }, []);

  const handleToggleConstraint = useCallback((constraintId: string) => {
    setDraft((current) => ({
      ...current,
      constraints: current.constraints.map((constraint) =>
        constraint.id === constraintId
          ? { ...constraint, disabled: !constraint.disabled }
          : constraint,
      ),
    }));
  }, []);

  const handleDeleteEntity = useCallback((entityId: string) => {
    setDraft((current) => ({
      ...current,
      entities: current.entities.filter((entity) => entity.id !== entityId),
      // 约束引用被删除的实体时一并移除，避免留下悬空引用。
      constraints: current.constraints.filter(
        (constraint) =>
          !constraint.entities.includes(entityId) &&
          !(constraint.points ?? []).some((ref) => ref.startsWith(entityId + '.')),
      ),
    }));
    setSelectedEntities((current) => current.filter((id) => id !== entityId));
    setSelectedPoints((current) =>
      current.filter((ref) => !ref.startsWith(entityId + '.')),
    );
  }, []);

  const handleSolve = useCallback(() => {
    const result = solveSketch(draft);
    setDraft(result.sketch);
    if (result.converged) {
      setSolveSummary(`求解收敛：${result.iterations} 次迭代，最大残差 ${result.maxResidual.toExponential(2)}`);
      setStatusMessage('草图求解已收敛', 'success');
      return;
    }
    const detail = result.unsatisfied.length > 0 ? result.unsatisfied.join('；') : '存在未满足的约束';
    setSolveSummary(`未收敛：${detail}`);
    setStatusMessage(`草图未完全收敛：${detail}`, 'warning');
  }, [draft, setStatusMessage]);

  const handleSave = useCallback(() => {
    if (!object) {
      setStatusMessage('草图对象已不存在', 'warning');
      return;
    }
    const result = cadService.updateSketch(object.id, draft);
    if (!result.ok) {
      setStatusMessage(result.errors.join('；'), 'warning');
      return;
    }
    setStatusMessage(result.message ?? '草图已保存到工程', 'success');
    setSolveSummary(null);
  }, [draft, object, setStatusMessage]);

  if (!object || object.kind !== 'sketch') {
    return null;
  }

  const isEntitySelected = (entityId: string): boolean => selectedEntities.includes(entityId);
  const isPointSelected = (ref: string): boolean => selectedPoints.includes(ref);

  return createPortal(
    <div
      className="em-sketch-editor"
      role="dialog"
      aria-modal="true"
      aria-label="草图编辑器"
      data-testid="sketch-editor"
    >
      <header className="em-sketch-editor__header">
        <span className="em-sketch-editor__title">{object.name}</span>
        <div className="em-sketch-editor__planes" role="group" aria-label="草图平面">
          {PLANES.map((plane) => (
            <button
              key={plane}
              type="button"
              className={
                'em-sketch-editor__plane' +
                (draft.plane === plane ? ' em-sketch-editor__plane--active' : '')
              }
              aria-pressed={draft.plane === plane}
              data-testid={'sketch-plane-' + plane}
              onClick={() => setDraft((current) => ({ ...current, plane }))}
            >
              {plane.toUpperCase()}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="em-sketch-editor__close"
          onClick={closeSketchEditor}
          aria-label="关闭草图编辑器"
          data-testid="sketch-editor-close"
        >
          <X size={15} />
        </button>
      </header>

      <div className="em-sketch-editor__body">
        <aside className="em-sketch-editor__side em-sketch-editor__side--tools">
          <span className="em-sketch-editor__side-title">绘制工具</span>
          {TOOLS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={
                  'em-sketch-editor__tool' +
                  (tool === item.id ? ' em-sketch-editor__tool--active' : '')
                }
                aria-pressed={tool === item.id}
                data-testid={'sketch-tool-' + item.id}
                onClick={() => {
                  setTool(item.id);
                  setPending(null);
                }}
              >
                <Icon size={13} strokeWidth={1.8} />
                {item.label}
              </button>
            );
          })}

          <span className="em-sketch-editor__side-title">约束</span>
          <input
            className="em-sketch-editor__value"
            type="number"
            value={constraintValue}
            placeholder="数值（mm / °）"
            aria-label="约束数值"
            data-testid="sketch-constraint-value"
            onChange={(event) => setConstraintValue(event.target.value)}
          />
          {CONSTRAINT_BUTTONS.map((item) => (
            <button
              key={item.kind}
              type="button"
              className="em-sketch-editor__tool"
              title={item.hint}
              data-testid={'sketch-constraint-' + item.kind}
              onClick={() => handleAddConstraint(item.kind, item.needsValue)}
            >
              {SKETCH_CONSTRAINT_LABELS[item.kind]}
            </button>
          ))}
        </aside>

        <div className="em-sketch-editor__canvas">
          <svg
            ref={svgRef}
            className="em-sketch-editor__svg"
            viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
            preserveAspectRatio="xMidYMid meet"
            data-testid="sketch-canvas"
            onMouseDown={handleCanvasMouseDown}
          >
            <g className="em-sketch-editor__entities">
              {draft.entities.map((entity) => (
                <EntityShape
                  key={entity.id}
                  entity={entity}
                  selected={isEntitySelected(entity.id)}
                  onMouseDown={(event) => handleEntityMouseDown(event, entity.id)}
                />
              ))}
            </g>
            <g className="em-sketch-editor__points">
              {pointHandles.map((handle) => (
                <circle
                  key={handle.ref}
                  className={
                    'em-sketch-editor__point' +
                    (isPointSelected(handle.ref) ? ' em-sketch-editor__point--selected' : '')
                  }
                  cx={handle.point.x}
                  cy={-handle.point.y}
                  r={3.5}
                  data-testid={'sketch-point-' + handle.ref}
                  onMouseDown={(event) => handlePointMouseDown(event, handle.ref)}
                />
              ))}
            </g>
            {pending ? (
              <circle
                className="em-sketch-editor__pending"
                cx={pending.x}
                cy={-pending.y}
                r={3}
                data-testid="sketch-pending-point"
              />
            ) : null}
          </svg>
          <p className="em-sketch-editor__hint">
            {tool === 'select'
              ? '点击几何体或端点进行选择，按住 Ctrl 可多选；Ctrl + 点击空白处清除选择。'
              : '在画布上依次点击两个位置完成绘制。'}
          </p>
        </div>

        <aside className="em-sketch-editor__side">
          <span className="em-sketch-editor__side-title">
            几何（{draft.entities.length}）
          </span>
          {draft.entities.length === 0 ? (
            <p className="em-sketch-editor__empty">尚未绘制几何体</p>
          ) : (
            <ul className="em-sketch-editor__list">
              {draft.entities.map((entity) => (
                <li key={entity.id} className="em-sketch-editor__list-item">
                  <button
                    type="button"
                    className="em-sketch-editor__list-label"
                    data-testid={'sketch-entity-' + entity.id}
                    onClick={(event) => handleEntityMouseDown(event, entity.id)}
                  >
                    {SKETCH_ENTITY_LABELS[entity.kind]}
                  </button>
                  <button
                    type="button"
                    className="em-sketch-editor__list-action"
                    aria-label={'删除' + SKETCH_ENTITY_LABELS[entity.kind]}
                    data-testid={'sketch-entity-delete-' + entity.id}
                    onClick={() => handleDeleteEntity(entity.id)}
                  >
                    <Trash2 size={12} strokeWidth={1.8} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <span className="em-sketch-editor__side-title">
            约束（{draft.constraints.length}）
          </span>
          {draft.constraints.length === 0 ? (
            <p className="em-sketch-editor__empty">尚未添加约束</p>
          ) : (
            <ul className="em-sketch-editor__list">
              {draft.constraints.map((constraint) => (
                <li key={constraint.id} className="em-sketch-editor__list-item">
                  <button
                    type="button"
                    className={
                      'em-sketch-editor__list-label' +
                      (constraint.disabled ? ' em-sketch-editor__list-label--off' : '')
                    }
                    title={constraint.disabled ? '已禁用，点击启用' : '点击禁用'}
                    data-testid={'sketch-constraint-item-' + constraint.id}
                    onClick={() => handleToggleConstraint(constraint.id)}
                  >
                    {SKETCH_CONSTRAINT_LABELS[constraint.kind]}
                    {typeof constraint.value === 'number' ? ` = ${constraint.value}` : ''}
                  </button>
                  <button
                    type="button"
                    className="em-sketch-editor__list-action"
                    aria-label="删除约束"
                    data-testid={'sketch-constraint-delete-' + constraint.id}
                    onClick={() => handleDeleteConstraint(constraint.id)}
                  >
                    <Trash2 size={12} strokeWidth={1.8} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>

      <footer className="em-sketch-editor__footer">
        <span className="em-sketch-editor__summary" data-testid="sketch-editor-summary">
          {solveSummary ?? '草图尚未求解'}
        </span>
        <span className="em-sketch-editor__actions">
          <button
            type="button"
            className="em-sketch-editor__action"
            data-testid="sketch-solve"
            onClick={handleSolve}
          >
            <Ruler size={13} strokeWidth={1.8} />
            求解
          </button>
          <button
            type="button"
            className="em-sketch-editor__action em-sketch-editor__action--primary"
            data-testid="sketch-save"
            onClick={handleSave}
          >
            保存到工程
          </button>
        </span>
      </footer>
    </div>,
    document.body,
  );
}

interface EntityShapeProps {
  entity: SketchEntity;
  selected: boolean;
  onMouseDown: (event: React.MouseEvent<Element>) => void;
}

/** 按实体类型绘制几何图形。 */
function EntityShape({ entity, selected, onMouseDown }: EntityShapeProps) {
  const className =
    'em-sketch-editor__entity' + (selected ? ' em-sketch-editor__entity--selected' : '');

  if (entity.kind === 'line') {
    return (
      <line
        className={className}
        x1={entity.start.x}
        y1={-entity.start.y}
        x2={entity.end.x}
        y2={-entity.end.y}
        data-testid={'sketch-geometry-' + entity.id}
        onMouseDown={onMouseDown}
      />
    );
  }

  if (entity.kind === 'circle') {
    return (
      <circle
        className={className}
        cx={entity.center.x}
        cy={-entity.center.y}
        r={entity.radius}
        data-testid={'sketch-geometry-' + entity.id}
        onMouseDown={onMouseDown}
      />
    );
  }

  return (
    <rect
      className={className}
      x={entity.corner.x}
      y={-(entity.corner.y + entity.height)}
      width={entity.width}
      height={entity.height}
      data-testid={'sketch-geometry-' + entity.id}
      onMouseDown={onMouseDown}
    />
  );
}
