import { useMemo } from 'react';
import { MATERIAL_CATEGORY_LABELS, MATERIAL_PROPERTY_UNITS } from '../../core/materials';
import { formatMeasurement } from '../../core/units';
import { materialService } from '../../modules/materials/materialService';
import { selectSelectedObject, useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import { Modal } from './Modal';
import './MaterialLibraryDialog.css';

export interface MaterialLibraryDialogProps {
  onClose: () => void;
}

/**
 * 材料库对话框。
 *
 * 展示内置材料库的全部参数与来源，并可把材料直接分配给当前选中对象。
 * 材料库本身是只读数据，分配动作走可撤销命令。
 */
export function MaterialLibraryDialog({ onClose }: MaterialLibraryDialogProps) {
  const selectedObject = useDocumentStore(selectSelectedObject);
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);

  const materials = useMemo(() => materialService.list(), []);
  const libraryErrors = useMemo(() => materialService.libraryErrors(), []);

  const handleAssign = (materialId: string) => {
    const result = materialService.assignSelected(materialId);
    if (!result.ok) {
      setStatusMessage(result.errors.join('；'), 'warning');
      return;
    }
    if (result.message) {
      setStatusMessage(result.message, 'success');
    }
  };

  return (
    <Modal
      title="材料库"
      onClose={onClose}
      width={880}
      footer={
        <button type="button" className="em-button em-button--primary" onClick={onClose}>
          关闭
        </button>
      }
    >
      {libraryErrors.length > 0 ? (
        <p className="em-materials__error" data-testid="materials-library-error">
          材料库数据校验未通过：{libraryErrors.join('；')}
        </p>
      ) : null}

      <p className="em-materials__lead">
        共 {materials.length} 种材料。每种材料都标注了单位、数据来源与适用范围；
        不同牌号使用各自参数，不共用未经说明的数据。
      </p>

      <div className="em-materials__assign">
        <span className="em-materials__assign-label">
          {selectedObject ? `当前选中：${selectedObject.name}` : '当前未选中对象'}
        </span>
        <select
          className="em-materials__select"
          value={selectedObject?.materialId ?? ''}
          disabled={!selectedObject}
          data-testid="materials-assign-select"
          onChange={(event) => handleAssign(event.target.value)}
        >
          <option value="">未指定材料</option>
          {materials.map((material) => (
            <option key={material.id} value={material.id}>
              {material.grade} · {material.name}
            </option>
          ))}
        </select>
      </div>

      <div className="em-materials__table-wrap">
        <table className="em-materials__table">
          <thead>
            <tr>
              <th>牌号</th>
              <th>名称</th>
              <th>类别</th>
              <th>密度（{MATERIAL_PROPERTY_UNITS.density}）</th>
              <th>弹性模量（{MATERIAL_PROPERTY_UNITS.elasticModulus}）</th>
              <th>泊松比</th>
              <th>屈服强度（{MATERIAL_PROPERTY_UNITS.yieldStrength}）</th>
              <th>来源</th>
            </tr>
          </thead>
          <tbody>
            {materials.map((material) => (
              <tr key={material.id} data-testid={'materials-row-' + material.id}>
                <td className="em-mono">{material.grade}</td>
                <td>{material.name}</td>
                <td>{MATERIAL_CATEGORY_LABELS[material.category]}</td>
                <td className="em-mono">{formatMeasurement(material.properties.density)}</td>
                <td className="em-mono">
                  {material.properties.elasticModulus === undefined
                    ? '-'
                    : formatMeasurement(material.properties.elasticModulus)}
                </td>
                <td className="em-mono">
                  {material.properties.poissonRatio === undefined
                    ? '-'
                    : formatMeasurement(material.properties.poissonRatio)}
                </td>
                <td className="em-mono">
                  {material.properties.yieldStrength === undefined
                    ? '-'
                    : formatMeasurement(material.properties.yieldStrength)}
                </td>
                <td className="em-materials__source">
                  {material.source}
                  <span className="em-materials__scope">适用范围：{material.scope}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="em-materials__note">
        材料参数为教学用途的典型值，未经充分验证不得作为实际工程安全认证依据。
      </p>
    </Modal>
  );
}
