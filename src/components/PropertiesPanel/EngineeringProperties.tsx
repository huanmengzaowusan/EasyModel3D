import {
  areaAlternatives,
  formatMeasurement,
  massAlternatives,
  volumeAlternatives,
} from '../../core/units';
import { MATERIAL_PROPERTY_UNITS } from '../../core/materials';
import type { LengthUnit, MassUnit } from '../../core/types/document';
import type { ObjectEngineeringProperties } from '../../modules/properties/propertiesService';

export interface EngineeringPropertiesProps {
  properties: ObjectEngineeringProperties;
  /** 工程长度单位，用于展示重心坐标。 */
  lengthUnit: LengthUnit;
  /** 工程质量单位，用于展示质量主值。 */
  massUnit: MassUnit;
}

/** 主值 + 备选单位的换算文本。 */
function alternativeText(alternatives: { value: number; unit: string }[]): string | null {
  if (alternatives.length === 0) {
    return null;
  }
  return alternatives.map((item) => `${formatMeasurement(item.value)} ${item.unit}`).join(' ＝ ');
}

/**
 * 选中对象的工程属性区块。
 *
 * 展示内容区分「解析计算」（参数化定义）与「网格实测」（三角网格近似），
 * 并给出材料参数的数据来源，避免把网格近似结果当成精确 B-rep 结果。
 */
export function EngineeringProperties({
  properties,
  lengthUnit,
  massUnit,
}: EngineeringPropertiesProps) {
  const volumeAlt = alternativeText(volumeAlternatives(properties.volume));
  const areaAlt =
    properties.surfaceArea === null
      ? null
      : alternativeText(areaAlternatives(properties.surfaceArea));

  const massAlt =
    properties.mass === null ? null : alternativeText(massAlternatives(properties.mass / 1000));

  const deviationText =
    properties.meshVolumeDeviation === null
      ? null
      : `偏差 ${formatMeasurement(properties.meshVolumeDeviation, 3)}%`;

  return (
    <div className="em-properties__group" data-testid="properties-engineering">
      <span className="em-properties__group-title">工程属性</span>

      <dl className="em-properties__list">
        <div className="em-properties__row">
          <dt>体积</dt>
          <dd data-testid="properties-volume">
            <span className="em-properties__value">{formatMeasurement(properties.volume)} mm³</span>
            {volumeAlt ? <span className="em-properties__value-alt">{volumeAlt}</span> : null}
          </dd>
        </div>

        <div className="em-properties__row">
          <dt>表面积</dt>
          <dd data-testid="properties-surface-area">
            {properties.surfaceArea === null ? (
              <span className="em-properties__value em-properties__value--muted">
                不可用（{properties.surfaceAreaNote}）
              </span>
            ) : (
              <>
                <span className="em-properties__value">
                  {formatMeasurement(properties.surfaceArea)} mm²
                </span>
                {areaAlt ? <span className="em-properties__value-alt">{areaAlt}</span> : null}
              </>
            )}
          </dd>
        </div>

        <div className="em-properties__row">
          <dt>质量</dt>
          <dd data-testid="properties-mass">
            {properties.mass === null ? (
              <span className="em-properties__value em-properties__value--muted">
                未指定材料，无法计算
              </span>
            ) : (
              <>
                <span className="em-properties__value">
                  {formatMeasurement(
                    massUnit === 'g'
                      ? properties.mass
                      : massUnit === 't'
                        ? properties.mass / 1_000_000
                        : properties.mass / 1000,
                  )}{' '}
                  {massUnit}
                </span>
                {massAlt ? <span className="em-properties__value-alt">{massAlt}</span> : null}
              </>
            )}
          </dd>
        </div>

        <div className="em-properties__row">
          <dt>重心</dt>
          <dd className="em-mono" data-testid="properties-centroid">
            {properties.centroid.map((value) => formatMeasurement(value, 2)).join(', ')}{' '}
            {lengthUnit}
          </dd>
        </div>

        {properties.material ? (
          <>
            <div className="em-properties__row">
              <dt>密度</dt>
              <dd data-testid="properties-density">
                {formatMeasurement(properties.material.properties.density)}{' '}
                {MATERIAL_PROPERTY_UNITS.density}
              </dd>
            </div>
            <div className="em-properties__row">
              <dt>数据来源</dt>
              <dd className="em-properties__value--wrap" data-testid="properties-material-source">
                {properties.material.source}
              </dd>
            </div>
            <div className="em-properties__row">
              <dt>适用范围</dt>
              <dd className="em-properties__value--wrap" data-testid="properties-material-scope">
                {properties.material.scope}
              </dd>
            </div>
          </>
        ) : null}
      </dl>

      <p className="em-properties__note" data-testid="properties-method">
        体积与表面积按参数化定义解析计算（含缩放），不是 B-rep 精确内核结果。 网格实测体积{' '}
        {formatMeasurement(properties.meshVolume)} mm³
        {deviationText ? `（${deviationText}）` : ''}， 偏差来自三角网格离散，仅用于评估网格精度。
      </p>
    </div>
  );
}
