import { getPrimitiveSpec, listPrimitiveParameters } from '../../core/modeling/primitiveSpecs';
import { isPrimitiveObject } from '../../core/types/document';
import { selectSelectedObject, useDocumentStore } from '../../stores/documentStore';
import './PropertiesPanel.css';

function formatVector(values: [number, number, number], unit: string): string {
  return values.map((value) => value.toFixed(1)).join(' / ') + unit;
}

export function PropertiesPanel() {
  const document = useDocumentStore((state) => state.document);
  const selectedObject = useDocumentStore(selectSelectedObject);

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
              <dt>结构版本</dt>
              <dd className="em-mono">{document.schemaVersion}</dd>
            </div>
          </dl>
        </section>
        <section className="em-properties__section">
          <h3 className="em-properties__section-title">选中对象</h3>
          {selectedObject ? (
            <>
              <dl className="em-properties__list">
                <div className="em-properties__row">
                  <dt>名称</dt>
                  <dd data-testid="properties-object-name">{selectedObject.name}</dd>
                </div>
                <div className="em-properties__row">
                  <dt>ID</dt>
                  <dd className="em-mono">{selectedObject.id}</dd>
                </div>
                <div className="em-properties__row">
                  <dt>类型</dt>
                  <dd data-testid="properties-object-type">
                    {isPrimitiveObject(selectedObject)
                      ? getPrimitiveSpec(selectedObject.primitiveType).label
                      : selectedObject.kind}
                  </dd>
                </div>
                <div className="em-properties__row">
                  <dt>可见性</dt>
                  <dd>{selectedObject.visible ? '显示' : '隐藏'}</dd>
                </div>
              </dl>
              {isPrimitiveObject(selectedObject) ? (
                <dl className="em-properties__list" data-testid="properties-parameters">
                  {listPrimitiveParameters(
                    selectedObject.primitiveType,
                    selectedObject.parameters,
                  ).map((parameter) => (
                    <div className="em-properties__row" key={parameter.key}>
                      <dt>{parameter.label}</dt>
                      <dd className="em-mono">
                        {parameter.value} {document.lengthUnit}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              <dl className="em-properties__list" data-testid="properties-transform">
                <div className="em-properties__row">
                  <dt>位置</dt>
                  <dd className="em-mono">
                    {formatVector(selectedObject.transform.position, ' mm')}
                  </dd>
                </div>
                <div className="em-properties__row">
                  <dt>旋转</dt>
                  <dd className="em-mono">
                    {formatVector(selectedObject.transform.rotation, '°')}
                  </dd>
                </div>
                <div className="em-properties__row">
                  <dt>缩放</dt>
                  <dd className="em-mono">{formatVector(selectedObject.transform.scale, '×')}</dd>
                </div>
              </dl>
              <p className="em-properties__note">参数编辑将在阶段 4 开放。</p>
            </>
          ) : (
            <p className="em-empty-hint">
              未选中对象。
              <br />
              在左侧模型树中点击对象，即可在此查看其参数。
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
