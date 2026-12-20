/**
 * 分析结果对话框（阶段 11）。
 *
 * 展示真实求解结果：摘要与极值、云图场量与变形比例控制、数值范围、
 * 过期提示，以及 CSV 与分析报告导出。
 * 所有导出内容来自求解数据，不伪造任何数值；无结果时明确说明。
 */

import { useMemo, useState } from 'react';
import {
  isResultStale,
  RESULT_FIELD_LABELS,
  RESULT_FIELD_UNITS,
  resultFieldValues,
  valuesRange,
  type ResultFieldKey,
} from '../../core/simulation/resultModel';
import { MAX_DEFORMATION_SCALE, useResultStore } from '../../stores/resultStore';
import { useDocumentStore } from '../../stores/documentStore';
import { isMeshObject } from '../../core/types/document';
import {
  exportAnalysisReport,
  exportDisplacementCsv,
  exportStressCsv,
  type ExportOutcome,
} from '../../modules/simulation/resultService';
import { Modal } from '../common/Modal';
import './ResultsDialog.css';

export interface ResultsDialogProps {
  onClose: () => void;
}

/** 场量下拉的选项顺序。 */
const FIELD_OPTIONS: ResultFieldKey[] = [
  'displacement-magnitude',
  'displacement-x',
  'displacement-y',
  'displacement-z',
  'von-mises',
];

/** 格式化显示数字（不篡改原始数据）。 */
function displayNumber(value: number, digits = 4): string {
  if (!Number.isFinite(value)) {
    return '—';
  }
  return String(Number(value.toFixed(digits)));
}

function formatIso(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString('zh-CN');
}

function describeExportOutcome(
  outcome: ExportOutcome,
  successMessage: (filePath: string) => string,
): { message: string; tone: 'success' | 'warning' } {
  if (!outcome.ok) {
    return { message: outcome.errors.join('；'), tone: 'warning' };
  }
  if (outcome.canceled) {
    return { message: '已取消导出', tone: 'success' };
  }
  return { message: successMessage(outcome.filePath ?? ''), tone: 'success' };
}

export function ResultsDialog({ onClose }: ResultsDialogProps) {
  const document = useDocumentStore((state) => state.document);
  const result = useResultStore((state) => state.result);
  const log = useResultStore((state) => state.log);
  const field = useResultStore((state) => state.field);
  const deformationScale = useResultStore((state) => state.deformationScale);
  const overlayVisible = useResultStore((state) => state.overlayVisible);
  const setField = useResultStore((state) => state.setField);
  const setDeformationScale = useResultStore((state) => state.setDeformationScale);
  const setOverlayVisible = useResultStore((state) => state.setOverlayVisible);

  const [errors, setErrors] = useState<string[]>([]);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const meshObject = useMemo(() => {
    if (!result) {
      return null;
    }
    const object = document.objects.find((item) => item.id === result.meshObjectId);
    return object && isMeshObject(object) ? object : null;
  }, [document.objects, result]);

  const staleness = useMemo(
    () => (result ? isResultStale(result, meshObject?.mesh ?? null) : null),
    [result, meshObject],
  );

  const fieldRange = useMemo(() => {
    if (!result) {
      return null;
    }
    const values = resultFieldValues(result, field);
    return values ? valuesRange(values) : null;
  }, [result, field]);

  if (!result) {
    return (
      <Modal
        title="分析结果"
        onClose={onClose}
        width={560}
        footer={
          <button type="button" className="em-button em-button--primary" onClick={onClose}>
            关闭
          </button>
        }
      >
        <p className="em-results__hint" data-testid="results-empty">
          当前会话还没有求解结果。请先在「分析 → 前处理」生成网格并定义工况，
          再执行「分析 → 求解」。
        </p>
        {log ? (
          <details className="em-results__log">
            <summary>查看最近一次求解日志</summary>
            <pre>{log}</pre>
          </details>
        ) : null}
      </Modal>
    );
  }

  const runExport = async (kind: 'displacement' | 'stress' | 'report') => {
    setBusy(true);
    setErrors([]);
    setStatusText(null);
    try {
      const outcome =
        kind === 'displacement'
          ? await exportDisplacementCsv()
          : kind === 'stress'
            ? await exportStressCsv()
            : await exportAnalysisReport();
      const described = describeExportOutcome(outcome, (filePath) => `已导出：${filePath}`);
      if (described.tone === 'success') {
        setStatusText(described.message);
      } else {
        setErrors([described.message]);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="分析结果"
      onClose={onClose}
      width={640}
      footer={
        <button type="button" className="em-button em-button--primary" onClick={onClose}>
          关闭
        </button>
      }
    >
      <section className="em-results__section" data-testid="results-summary">
        <h3>求解信息</h3>
        <div className="em-results__metrics">
          <span>
            求解器：<strong>CalculiX {result.solverVersion ?? '（版本未知）'}</strong>
          </span>
          <span>求解时间：{formatIso(result.solvedAt)}</span>
          <span>
            节点：<strong>{result.nodeCount}</strong>
          </span>
          <span>
            四面体单元：<strong>{result.tetCount}</strong>
          </span>
          <span>单位：长度 mm · 应力 MPa</span>
        </div>
      </section>

      <section className="em-results__section" data-testid="results-extremes">
        <h3>极值</h3>
        <div className="em-results__metrics">
          <span>
            最大合位移：<strong>{displayNumber(result.maxDisplacement.value)}</strong> mm（节点{' '}
            <strong>{result.maxDisplacement.nodeIndex + 1}</strong>）
          </span>
          {result.maxVonMises ? (
            <span>
              最大 von Mises：<strong>{displayNumber(result.maxVonMises.value)}</strong> MPa（节点{' '}
              <strong>{result.maxVonMises.nodeIndex + 1}</strong>）
            </span>
          ) : (
            <span className="em-results__hint">本次求解没有应力结果</span>
          )}
          {result.minVonMises ? (
            <span>
              最小 von Mises：<strong>{displayNumber(result.minVonMises.value)}</strong> MPa
            </span>
          ) : null}
        </div>
        {result.warnings.length > 0 ? (
          <ul className="em-results__issues" data-testid="results-warnings">
            {result.warnings.map((warning, index) => (
              <li key={index}>{warning}</li>
            ))}
          </ul>
        ) : null}
      </section>

      {staleness?.stale ? (
        <p className="em-results__stale" data-testid="results-stale">
          {staleness.reason}；云图与导出仅供参考，建议重新求解。
        </p>
      ) : null}

      <section className="em-results__section" data-testid="results-display">
        <h3>云图显示</h3>
        <div className="em-results__row">
          <label>
            场量
            <select
              value={field}
              onChange={(event) => setField(event.target.value as ResultFieldKey)}
              data-testid="results-field"
            >
              {FIELD_OPTIONS.map((key) => (
                <option key={key} value={key} disabled={key === 'von-mises' && !result.vonMises}>
                  {RESULT_FIELD_LABELS[key]}（{RESULT_FIELD_UNITS[key]}）
                </option>
              ))}
            </select>
          </label>
          <label>
            变形比例 ×{deformationScale.toFixed(1)}
            <input
              type="range"
              min="0"
              max={MAX_DEFORMATION_SCALE}
              step="0.1"
              value={deformationScale}
              onChange={(event) => setDeformationScale(Number.parseFloat(event.target.value))}
              data-testid="results-scale"
            />
          </label>
          <button
            type="button"
            className="em-button"
            onClick={() => setDeformationScale(1)}
            data-testid="results-scale-real"
          >
            真实比例
          </button>
          <label className="em-results__checkbox">
            <input
              type="checkbox"
              checked={overlayVisible}
              onChange={(event) => setOverlayVisible(event.target.checked)}
              data-testid="results-overlay-toggle"
            />
            在视口显示云图
          </label>
        </div>
        <p className="em-results__hint">
          {fieldRange
            ? `当前场量范围：${displayNumber(fieldRange.min)} ~ ${displayNumber(fieldRange.max)} ${
                RESULT_FIELD_UNITS[field]
              }（图例见三维视口右侧）`
            : '当前场量没有可用数据'}
        </p>
      </section>

      <section className="em-results__section" data-testid="results-export">
        <h3>导出</h3>
        <div className="em-results__row">
          <button
            type="button"
            className="em-button"
            disabled={busy || staleness?.stale === true}
            onClick={() => void runExport('displacement')}
            data-testid="results-export-displacement"
          >
            导出位移 CSV
          </button>
          <button
            type="button"
            className="em-button"
            disabled={busy || !result.vonMises || staleness?.stale === true}
            onClick={() => void runExport('stress')}
            data-testid="results-export-stress"
          >
            导出应力 CSV
          </button>
          <button
            type="button"
            className="em-button"
            disabled={busy || !document.simulation || staleness?.stale === true}
            onClick={() => void runExport('report')}
            data-testid="results-export-report"
          >
            导出分析报告
          </button>
        </div>
        <p className="em-results__hint">报告包含求解器版本、网格信息、边界条件与结果摘要。</p>
      </section>

      {statusText ? (
        <p className="em-results__ok" data-testid="results-status">
          {statusText}
        </p>
      ) : null}
      {errors.length > 0 ? (
        <ul className="em-results__issues" data-testid="results-errors">
          {errors.map((message, index) => (
            <li key={index}>{message}</li>
          ))}
        </ul>
      ) : null}
      {log ? (
        <details className="em-results__log">
          <summary>查看求解日志</summary>
          <pre>{log}</pre>
        </details>
      ) : null}
    </Modal>
  );
}
