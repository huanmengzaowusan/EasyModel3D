import { useDocumentStore } from '../../stores/documentStore';
import './PropertiesPanel.css';

export function PropertiesPanel() {
  const document = useDocumentStore((state) => state.document);
  const selectedObjectId = useDocumentStore((state) => state.selectedObjectId);
  const selectedObject = selectedObjectId
    ? (document.objects.find((object) => object.id === selectedObjectId) ?? null)
    : null;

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
            <dl className="em-properties__list">
              <div className="em-properties__row">
                <dt>名称</dt>
                <dd>{selectedObject.name}</dd>
              </div>
              <div className="em-properties__row">
                <dt>ID</dt>
                <dd className="em-mono">{selectedObject.id}</dd>
              </div>
              <div className="em-properties__row">
                <dt>类型</dt>
                <dd>{selectedObject.kind}</dd>
              </div>
            </dl>
          ) : (
            <p className="em-empty-hint">
              未选中对象。
              <br />
              阶段 4 起可在视口中点选模型，并在此处编辑尺寸与位置。
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
