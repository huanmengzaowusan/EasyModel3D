import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { listFeatureParameters } from '../../core/cad/parameters';
import { BOOLEAN_OPERATION_LABELS, FEATURE_TYPE_LABELS } from '../../core/cad/types';
import { listDependents } from '../../core/cad/signature';
import { getPrimitiveSpec, listPrimitiveParameters } from '../../core/modeling/primitiveSpecs';
import { countSketchEntities } from '../../core/sketch/profile';
import {
  isFeatureObject,
  isPrimitiveObject,
  isSketchObject,
  isSolidObject,
  type ModelObject,
  type Vec3,
} from '../../core/types/document';
import { convertMass, formatMeasurement } from '../../core/units';
import { shapeService } from '../../modules/cad/shapeService';
import type { KernelMeasurements } from '../../engines/kernel/types';
import { materialService } from '../../modules/materials/materialService';
import { propertiesService } from '../../modules/properties/propertiesService';
import { selectionService, type EditingResult } from '../../modules/selection/selectionService';
import { selectSelectedObject, useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import { useKernelStatus } from '../common/useKernelStatus';
import { EngineeringProperties } from './EngineeringProperties';
import { KernelProperties } from './KernelProperties';
import { MaterialSelector } from './MaterialSelector';
import { NumberField } from './NumberField';
import './PropertiesPanel.css';

interface TextFieldProps {
  label: string;
  value: string;
  disabled?: boolean;
  testId?: string;
  onCommit: (value: string) => boolean;
}

/** 可编辑名称输入框：失焦或回车时提交，非法输入回退。 */
function TextField({ label, value, disabled, testId, onCommit }: TextFieldProps) {
  const [text, setText] = useState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setText(value);
    }
  }, [value, focused]);

  const commit = () => {
    if (text.trim() === value) {
      return;
    }
    if (!onCommit(text)) {
      setText(value);
    }
  };

  return (
    <div className="em-field">
      <label className="em-field__label" htmlFor={testId ? testId + '-input' : undefined}>
        {label}
      </label>
      <div className="em-field__control">
        <input
          id={testId ? testId + '-input' : undefined}
          className="em-field__input em-field__input--text"
          type="text"
          value={text}
          disabled={disabled}
          data-testid={testId}
          onChange={(event) => setText(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.currentTarget.blur();
            }
            if (event.key === 'Escape') {
              setText(value);
              event.currentTarget.blur();
            }
          }}
        />
      </div>
    </div>
  );
}

export function PropertiesPanel() {
  const document = useDocumentStore((state) => state.document);
  const selectedObject = useDocumentStore(selectSelectedObject);
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);
  const openSketchEditor = useUiStore((state) => state.openSketchEditor);
  const { status: kernelStatus } = useKernelStatus();

  /** 统一的编辑反馈：成功提示绿色，失败提示警告色并返回 false。 */
  const report = useCallback(
    (result: EditingResult): boolean => {
      if (result.ok) {
        if (result.message) {
          setStatusMessage(result.message, 'success');
        }
        return true;
      }
      setStatusMessage(result.errors.join('；'), 'warning');
      return false;
    },
    [setStatusMessage],
  );

  const commitParameter = useCallback(
    (key: string) => (value: number) => report(selectionService.updateParameters({ [key]: value })),
    [report],
  );

  const commitPosition = useCallback(
    (axis: number) => (value: number) => {
      if (!selectedObject) {
        return false;
      }
      const position = [...selectedObject.transform.position] as Vec3;
      position[axis] = value;
      return report(selectionService.updateTransform({ position }));
    },
    [report, selectedObject],
  );

  const commitRotation = useCallback(
    (axis: number) => (value: number) => {
      if (!selectedObject) {
        return false;
      }
      const rotation = [...selectedObject.transform.rotation] as Vec3;
      rotation[axis] = value;
      return report(selectionService.updateTransform({ rotation }));
    },
    [report, selectedObject],
  );

  const commitScale = useCallback(
    (axis: number) => (value: number) => {
      if (!selectedObject) {
        return false;
      }
      const scale = [...selectedObject.transform.scale] as Vec3;
      scale[axis] = value;
      return report(selectionService.updateTransform({ scale }));
    },
    [report, selectedObject],
  );

  const handleRename = useCallback(
    (value: string) => report(selectionService.rename(value)),
    [report],
  );

  const handleDelete = useCallback(() => {
    report(selectionService.deleteSelected());
  }, [report]);

  /** 材料分配：走可撤销命令，失败时给出明确提示。 */
  const handleMaterialChange = useCallback(
    (materialId: string | null) => {
      if (!selectedObject) {
        return false;
      }
      const result = materialService.assign(selectedObject.id, materialId);
      if (!result.ok) {
        setStatusMessage(result.errors.join('；'), 'warning');
        return false;
      }
      if (result.message) {
        setStatusMessage(result.message, 'success');
      }
      return true;
    },
    [selectedObject, setStatusMessage],
  );

  const materials = useMemo(() => materialService.list(), []);
  // 内核精确测量：内核未就绪时不测量，避免界面出现无意义的错误提示。
  const kernelMeasurements = useMemo(() => {
    if (kernelStatus !== 'ready') {
      return new Map<string, KernelMeasurements>();
    }
    return shapeService.measureAll(document.objects);
  }, [document.objects, kernelStatus]);
  const summary = useMemo(
    () => propertiesService.getProjectSummary(document.objects, kernelMeasurements),
    [document.objects, kernelMeasurements],
  );
  const properties = useMemo(
    () => propertiesService.getObjectProperties(selectedObject),
    [selectedObject],
  );

  const primitiveParameters =
    selectedObject && isPrimitiveObject(selectedObject)
      ? listPrimitiveParameters(selectedObject.primitiveType, selectedObject.parameters)
      : [];

  // 阶段 8：按对象类型给出对应的参数与信息区块。
  const sketchObject = selectedObject && isSketchObject(selectedObject) ? selectedObject : null;
  const featureObject = selectedObject && isFeatureObject(selectedObject) ? selectedObject : null;
  const solidObject = selectedObject && isSolidObject(selectedObject) ? selectedObject : null;
  const featureParameters = featureObject
    ? listFeatureParameters(featureObject.feature.type, featureObject.parameters)
    : [];
  const sketchCounts = sketchObject ? countSketchEntities(sketchObject.sketch) : null;
  const dependents = selectedObject ? listDependents(selectedObject.id, document.objects) : [];

  /** 按对象 ID 取得名称，引用失效时明确说明。 */
  const objectNameOf = (objectId: string): string => {
    const target = document.objects.find((object) => object.id === objectId);
    return target ? target.name : '（对象已删除）';
  };

  const solidSourceText =
    solidObject === null
      ? ''
      : solidObject.solid.type === 'boolean'
        ? `${BOOLEAN_OPERATION_LABELS[solidObject.solid.operation]}：${objectNameOf(
            solidObject.solid.firstObjectId,
          )} 与 ${objectNameOf(solidObject.solid.secondObjectId)}`
        : `STEP 导入（${solidObject.solid.fileName}）`;

  /** 对象类型的中文名称。 */
  const objectTypeLabel = (object: ModelObject): string => {
    if (isPrimitiveObject(object)) {
      return getPrimitiveSpec(object.primitiveType).label;
    }
    if (isSketchObject(object)) {
      return '草图';
    }
    if (isFeatureObject(object)) {
      return `${FEATURE_TYPE_LABELS[object.feature.type]}特征`;
    }
    if (isSolidObject(object)) {
      return '实体';
    }
    return '网格';
  };

  /** 打开选中草图的编辑器。 */
  const handleEditSketch = useCallback(() => {
    if (!selectedObject) {
      return;
    }
    openSketchEditor(selectedObject.id);
  }, [openSketchEditor, selectedObject]);

  return (
    <div className="em-panel em-properties" data-testid="properties-panel">
      <div className="em-panel__header">
        <span className="em-panel__title">属性</span>
        <span className="em-badge">{selectedObject ? '已选中 1' : '未选中'}</span>
      </div>
      <div className="em-panel__content em-scrollbar">
        <section className="em-properties__section">
          <h3 className="em-properties__section-title">工程</h3>
          <dl className="em-properties__list">
            <div className="em-properties__row">
              <dt>名称</dt>
              <dd>{document.name}</dd>
            </div>
            <div className="em-properties__row">
              <dt>长度单位</dt>
              <dd>{document.lengthUnit}</dd>
            </div>
            <div className="em-properties__row">
              <dt>质量单位</dt>
              <dd>{document.massUnit}</dd>
            </div>
            <div className="em-properties__row">
              <dt>对象数量</dt>
              <dd>{document.objects.length}</dd>
            </div>
            <div className="em-properties__row">
              <dt>总体积</dt>
              <dd data-testid="properties-total-volume">
                {formatMeasurement(summary.totalVolume)} mm³
              </dd>
            </div>
            <div className="em-properties__row">
              <dt>总表面积</dt>
              <dd data-testid="properties-total-area">
                {formatMeasurement(summary.totalSurfaceArea)} mm²
              </dd>
            </div>
            <div className="em-properties__row">
              <dt>总质量</dt>
              <dd data-testid="properties-total-mass">
                {summary.objectsWithMaterial === 0
                  ? '未指定材料'
                  : formatMeasurement(
                      convertMass(summary.totalMass / 1000, 'kg', document.massUnit),
                    ) +
                    ' ' +
                    document.massUnit}
              </dd>
            </div>
            <div className="em-properties__row">
              <dt>结构版本</dt>
              <dd className="em-mono">{document.schemaVersion}</dd>
            </div>
          </dl>
          {summary.objectsWithoutMaterial > 0 ? (
            <p className="em-properties__note" data-testid="properties-missing-material">
              {summary.objectsWithoutMaterial} 个对象未指定材料，未计入总质量。
            </p>
          ) : null}
        </section>
        <section className="em-properties__section">
          <h3 className="em-properties__section-title">选中对象</h3>
          {selectedObject ? (
            <>
              <div className="em-properties__group">
                <TextField
                  label="名称"
                  value={selectedObject.name}
                  testId="properties-name-input"
                  onCommit={handleRename}
                />
                <dl className="em-properties__list">
                  <div className="em-properties__row">
                    <dt>ID</dt>
                    <dd className="em-mono">{selectedObject.id}</dd>
                  </div>
                  <div className="em-properties__row">
                    <dt>类型</dt>
                    <dd data-testid="properties-object-type">
                      {objectTypeLabel(selectedObject)}
                    </dd>
                  </div>
                  <div className="em-properties__row">
                    <dt>可见性</dt>
                    <dd>{selectedObject.visible ? '显示' : '隐藏'}</dd>
                  </div>
                </dl>
              </div>

              {primitiveParameters.length > 0 ? (
                <div className="em-properties__group" data-testid="properties-parameters">
                  <span className="em-properties__group-title">尺寸</span>
                  {primitiveParameters.map((parameter) => (
                    <NumberField
                      key={parameter.key}
                      label={parameter.label}
                      value={parameter.value}
                      unit={document.lengthUnit}
                      step={0.5}
                      testId={'properties-parameter-' + parameter.key}
                      onCommit={commitParameter(parameter.key)}
                    />
                  ))}
                </div>
              ) : null}

              {sketchObject && sketchCounts ? (
                <div className="em-properties__group" data-testid="properties-sketch">
                  <span className="em-properties__group-title">草图</span>
                  <dl className="em-properties__list">
                    <div className="em-properties__row">
                      <dt>所在平面</dt>
                      <dd>{sketchObject.sketch.plane.toUpperCase()}</dd>
                    </div>
                    <div className="em-properties__row">
                      <dt>几何实体</dt>
                      <dd>
                        {sketchCounts.lines + sketchCounts.circles + sketchCounts.rectangles}
                      </dd>
                    </div>
                    <div className="em-properties__row">
                      <dt>约束</dt>
                      <dd>{sketchCounts.constraints}</dd>
                    </div>
                    <div className="em-properties__row">
                      <dt>依赖它的特征</dt>
                      <dd>{dependents.length}</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    className="em-properties__action"
                    onClick={handleEditSketch}
                    data-testid="properties-edit-sketch"
                  >
                    <Pencil size={12} strokeWidth={1.8} />
                    编辑草图
                  </button>
                </div>
              ) : null}

              {featureObject ? (
                <div className="em-properties__group" data-testid="properties-feature">
                  <span className="em-properties__group-title">特征</span>
                  <dl className="em-properties__list">
                    <div className="em-properties__row">
                      <dt>特征类型</dt>
                      <dd>{FEATURE_TYPE_LABELS[featureObject.feature.type]}</dd>
                    </div>
                    <div className="em-properties__row">
                      <dt>依赖草图</dt>
                      <dd data-testid="properties-feature-sketch">
                        {objectNameOf(featureObject.feature.sketchId)}
                      </dd>
                    </div>
                  </dl>
                  {featureParameters.map((parameter) => (
                    <NumberField
                      key={parameter.key}
                      label={parameter.label}
                      value={parameter.value}
                      unit={parameter.unit}
                      step={parameter.step}
                      testId={'properties-parameter-' + parameter.key}
                      onCommit={commitParameter(parameter.key)}
                    />
                  ))}
                  <p className="em-properties__note">
                    修改特征参数后会自动重新求值；草图变化时，依赖它的特征同样会自动重算。
                  </p>
                </div>
              ) : null}

              {solidObject ? (
                <div className="em-properties__group" data-testid="properties-solid">
                  <span className="em-properties__group-title">实体</span>
                  <dl className="em-properties__list">
                    <div className="em-properties__row">
                      <dt>来源</dt>
                      <dd data-testid="properties-solid-source">{solidSourceText}</dd>
                    </div>
                  </dl>
                  <p className="em-properties__note">
                    实体保存的是生成配方：来源对象变化时结果会自动重新计算。
                  </p>
                </div>
              ) : null}

              <KernelProperties object={selectedObject} objects={document.objects} />

              <div className="em-properties__group" data-testid="properties-material">
                <span className="em-properties__group-title">材料</span>
                <MaterialSelector
                  materials={materials}
                  materialId={selectedObject.materialId}
                  onChange={handleMaterialChange}
                  testId="properties-material-select"
                />
                {properties && properties.material ? (
                  <p className="em-properties__note" data-testid="properties-material-note">
                    {properties.material.grade} · {properties.material.name}：密度{' '}
                    {formatMeasurement(properties.material.properties.density)} g/cm³，来源{' '}
                    {properties.material.source}
                  </p>
                ) : (
                  <p className="em-properties__note" data-testid="properties-material-note">
                    未指定材料，无法计算质量。
                  </p>
                )}
              </div>

              {properties ? (
                <EngineeringProperties
                  properties={properties}
                  lengthUnit={document.lengthUnit}
                  massUnit={document.massUnit}
                />
              ) : null}

              <div className="em-properties__group" data-testid="properties-transform">
                <span className="em-properties__group-title">位置（{document.lengthUnit}）</span>
                <div className="em-properties__vector">
                  {(['X', 'Y', 'Z'] as const).map((axis, index) => (
                    <NumberField
                      key={axis}
                      label={axis}
                      value={selectedObject.transform.position[index]}
                      unit={document.lengthUnit}
                      step={1}
                      testId={'properties-position-' + axis.toLowerCase()}
                      onCommit={commitPosition(index)}
                    />
                  ))}
                </div>

                <span className="em-properties__group-title">旋转（°）</span>
                <div className="em-properties__vector">
                  {(['X', 'Y', 'Z'] as const).map((axis, index) => (
                    <NumberField
                      key={axis}
                      label={axis}
                      value={selectedObject.transform.rotation[index]}
                      unit="°"
                      step={1}
                      testId={'properties-rotation-' + axis.toLowerCase()}
                      onCommit={commitRotation(index)}
                    />
                  ))}
                </div>

                <span className="em-properties__group-title">缩放（×）</span>
                <div className="em-properties__vector">
                  {(['X', 'Y', 'Z'] as const).map((axis, index) => (
                    <NumberField
                      key={axis}
                      label={axis}
                      value={selectedObject.transform.scale[index]}
                      unit="×"
                      step={0.1}
                      testId={'properties-scale-' + axis.toLowerCase()}
                      onCommit={commitScale(index)}
                    />
                  ))}
                </div>
              </div>

              <button
                type="button"
                className="em-properties__danger"
                onClick={handleDelete}
                data-testid="properties-delete"
              >
                <Trash2 size={12} strokeWidth={1.8} />
                删除对象
              </button>
            </>
          ) : (
            <p className="em-empty-hint">
              未选中对象。
              <br />
              在三维视口中点击模型，或在左侧模型树中点击对象，即可在此查看并编辑其参数。
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
