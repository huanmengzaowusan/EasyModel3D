/**
 * 几何内核属性区块（精确 B-rep 测量）。
 *
 * 阶段 8 起，特征与实体的体积 / 表面积 / 重心由几何内核精确计算，
 * 不再使用阶段 7 的解析近似值；基础几何体仍走解析 + 网格实测的双通道。
 *
 * 内核为懒加载：未就绪时给出明确的加载入口，而不是显示空白或假数据。
 */

import { useMemo } from 'react';
import { Loader2 } from 'lucide-react';
import { formatMeasurement } from '../../core/units';
import type { ModelObject } from '../../core/types/document';
import { isFeatureObject, isSolidObject } from '../../core/types/document';
import { kernelService } from '../../modules/cad/kernelService';
import { shapeService } from '../../modules/cad/shapeService';
import { useKernelStatus } from '../common/useKernelStatus';
import { useUiStore } from '../../stores/uiStore';

export interface KernelPropertiesProps {
  object: ModelObject;
  /** 工程中的全部对象，用于解析依赖关系。 */
  objects: ModelObject[];
}

export function KernelProperties({ object, objects }: KernelPropertiesProps) {
  const { status, error } = useKernelStatus();
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);

  const measurable = isFeatureObject(object) || isSolidObject(object);
  const measurement = useMemo(() => {
    if (!measurable || status !== 'ready') {
      return null;
    }
    return shapeService.measure(object, objects);
  }, [measurable, object, objects, status]);

  if (!measurable) {
    return null;
  }

  const handleLoad = async () => {
    setStatusMessage('正在加载几何内核（首次加载约需数十秒）…', 'idle');
    const result = await kernelService.ensureReady();
    if (!result.ok) {
      setStatusMessage('几何内核加载失败：' + result.error.message, 'warning');
      return;
    }
    setStatusMessage('几何内核已就绪', 'success');
  };

  return (
    <div className="em-properties__group" data-testid="properties-kernel">
      <span className="em-properties__group-title">几何内核属性（精确 B-rep）</span>

      {status !== 'ready' ? (
        <>
          <p className="em-properties__note" data-testid="properties-kernel-not-ready">
            {status === 'failed'
              ? '几何内核加载失败：' + (error?.message ?? '未知原因')
              : status === 'loading'
                ? '几何内核正在加载…'
                : '几何内核尚未加载，加载后才能给出精确的体积与表面积。'}
          </p>
          {status === 'failed' ? null : (
            <button
              type="button"
              className="em-properties__action"
              onClick={() => void handleLoad()}
              disabled={status === 'loading'}
              data-testid="properties-kernel-load"
            >
              <Loader2 size={12} strokeWidth={1.8} />
              加载几何内核
            </button>
          )}
        </>
      ) : measurement && measurement.ok ? (
        <dl className="em-properties__list">
          <div className="em-properties__row">
            <dt>体积</dt>
            <dd data-testid="properties-kernel-volume">
              <span className="em-properties__value">
                {formatMeasurement(measurement.value.volume)} mm³
              </span>
            </dd>
          </div>
          <div className="em-properties__row">
            <dt>表面积</dt>
            <dd data-testid="properties-kernel-area">
              <span className="em-properties__value">
                {formatMeasurement(measurement.value.surfaceArea)} mm²
              </span>
            </dd>
          </div>
          <div className="em-properties__row">
            <dt>重心</dt>
            <dd className="em-mono" data-testid="properties-kernel-centroid">
              {measurement.value.centerOfMass
                .map((value) => formatMeasurement(value, 2))
                .join(', ')}{' '}
              mm
            </dd>
          </div>
        </dl>
      ) : (
        <p className="em-properties__note" data-testid="properties-kernel-error">
          {measurement && !measurement.ok
            ? '内核求值失败：' + measurement.error.message
            : '暂时无法计算该对象的精确几何量。'}
        </p>
      )}

      <p className="em-properties__note" data-testid="properties-kernel-source">
        数据来源：OpenCascade 几何内核（B-rep 精确计算，已计入对象缩放）。
      </p>
    </div>
  );
}
