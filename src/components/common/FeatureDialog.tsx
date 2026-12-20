import { useState } from 'react';
import { FEATURE_PARAMETER_SPECS } from '../../core/cad/parameters';
import { FEATURE_TYPE_LABELS, type FeatureAxis } from '../../core/cad/types';
import type { Vec3 } from '../../core/types/document';
import { cadService } from '../../modules/cad/cadService';
import { viewportController } from '../../modules/viewport/viewportController';
import { useDocumentStore } from '../../stores/documentStore';
import { useUiStore, type FeatureDialogRequest } from '../../stores/uiStore';
import { Modal } from './Modal';
import './FeatureDialog.css';

export interface FeatureDialogProps {
  request: FeatureDialogRequest;
  onClose: () => void;
}

/** 旋转轴选项：默认轴与三个坐标轴。 */
const AXIS_OPTIONS: { key: string; label: string; direction: Vec3 | null }[] = [
  { key: 'default', label: '默认轴（过原点，沿 Z 方向）', direction: null },
  { key: 'x', label: 'X 轴（过原点）', direction: [1, 0, 0] },
  { key: 'y', label: 'Y 轴（过原点）', direction: [0, 1, 0] },
  { key: 'z', label: 'Z 轴（过原点）', direction: [0, 0, 1] },
];

/**
 * 特征参数对话框。
 *
 * 创建拉伸 / 旋转特征前收集参数：
 * - 拉伸：距离（mm）；
 * - 旋转：角度（°）与旋转轴。
 *
 * 参数经领域层校验后才交给 CAD 服务创建特征，
 * 非法输入在对话框内明确提示，不会写入工程。
 */
export function FeatureDialog({ request, onClose }: FeatureDialogProps) {
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);
  const sketch = useDocumentStore((state) =>
    state.document.objects.find((object) => object.id === request.sketchId),
  );

  const spec = FEATURE_PARAMETER_SPECS[request.type][0];
  const [valueText, setValueText] = useState(request.type === 'extrude' ? '20' : '360');
  const [axisKey, setAxisKey] = useState('default');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    const value = Number(valueText);
    if (!Number.isFinite(value) || value < spec.min || value > spec.max) {
      setError(`「${spec.label}」必须在 ${spec.min} ~ ${spec.max} ${spec.unit} 之间`);
      return;
    }
    setError(null);
    setBusy(true);
    setStatusMessage('正在准备几何内核…', 'idle');

    const axisOption = AXIS_OPTIONS.find((option) => option.key === axisKey);
    const axis: FeatureAxis | undefined =
      request.type === 'revolve' && axisOption?.direction
        ? { point: [0, 0, 0], direction: axisOption.direction }
        : undefined;

    const result = await cadService.createFeature(
      request.sketchId,
      request.type,
      request.type === 'extrude' ? { distance: value } : { angle: value, axis },
    );
    setBusy(false);
    if (!result.ok || !result.value) {
      setError(result.errors.join('；'));
      setStatusMessage(result.errors.join('；'), 'warning');
      return;
    }
    setStatusMessage(result.message ?? '特征已创建', 'success');
    viewportController.fitModel();
    onClose();
  };

  return (
    <Modal
      title={`创建${FEATURE_TYPE_LABELS[request.type]}特征`}
      onClose={onClose}
      width={440}
      footer={
        <>
          <button type="button" className="em-button" onClick={onClose} disabled={busy}>
            取消
          </button>
          <button
            type="button"
            className="em-button em-button--primary"
            data-testid="feature-confirm"
            onClick={() => {
              void handleConfirm();
            }}
            disabled={busy}
          >
            {busy ? '正在生成…' : '创建'}
          </button>
        </>
      }
    >
      <p className="em-feature__lead">
        草图：{sketch ? sketch.name : request.sketchId}
        {request.type === 'extrude'
          ? '。拉伸方向垂直于草图平面。'
          : '。轮廓绕所选轴旋转生成实体。'}
      </p>

      <label className="em-feature__field">
        <span className="em-feature__label">
          {spec.label}（{spec.unit}）
        </span>
        <input
          className="em-feature__input em-mono"
          type="number"
          min={spec.min}
          max={spec.max}
          step={spec.step}
          value={valueText}
          data-testid="feature-value"
          disabled={busy}
          onChange={(event) => setValueText(event.target.value)}
        />
      </label>

      {request.type === 'revolve' ? (
        <label className="em-feature__field">
          <span className="em-feature__label">旋转轴</span>
          <select
            className="em-feature__input"
            value={axisKey}
            data-testid="feature-axis"
            disabled={busy}
            onChange={(event) => setAxisKey(event.target.value)}
          >
            {AXIS_OPTIONS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {error ? (
        <p className="em-feature__error" data-testid="feature-error">
          {error}
        </p>
      ) : null}
    </Modal>
  );
}