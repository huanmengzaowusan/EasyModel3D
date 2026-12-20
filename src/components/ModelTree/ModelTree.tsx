import { useMemo, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronRight,
  Circle,
  Combine,
  Cylinder,
  Eye,
  EyeOff,
  FolderTree,
  Grid3x3,
  Layers,
  Pencil,
  Triangle,
  type LucideIcon,
} from 'lucide-react';
import { listDependents } from '../../core/cad/signature';
import { BOOLEAN_OPERATION_LABELS } from '../../core/cad/types';
import {
  MODEL_TREE_GROUPS,
  groupObjectsByKind,
  isFeatureObject,
  isPrimitiveObject,
  isSketchObject,
  isSolidObject,
  type ModelObject,
  type PrimitiveType,
} from '../../core/types/document';
import { selectionService } from '../../modules/selection/selectionService';
import { useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import './ModelTree.css';

const GROUP_ICONS: Record<string, LucideIcon> = {
  solids: Box,
  sketches: Pencil,
  features: Layers,
  meshes: Grid3x3,
};

const PRIMITIVE_ICONS: Record<PrimitiveType, LucideIcon> = {
  box: Box,
  sphere: Circle,
  cylinder: Cylinder,
  cone: Triangle,
};

function objectIcon(object: ModelObject): LucideIcon {
  if (isPrimitiveObject(object)) {
    return PRIMITIVE_ICONS[object.primitiveType];
  }
  if (isSketchObject(object)) {
    return Pencil;
  }
  if (isFeatureObject(object)) {
    return Layers;
  }
  if (isSolidObject(object)) {
    return Combine;
  }
  return Grid3x3;
}

export function ModelTree() {
  const document = useDocumentStore((state) => state.document);
  const selectedObjectId = useDocumentStore((state) => state.selectedObjectId);
  const secondarySelectedObjectId = useDocumentStore((state) => state.secondarySelectedObjectId);
  const selectObject = useDocumentStore((state) => state.selectObject);
  const selectSecondaryObject = useDocumentStore((state) => state.selectSecondaryObject);
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);
  const openSketchEditor = useUiStore((state) => state.openSketchEditor);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const grouped = useMemo(() => groupObjectsByKind(document.objects), [document.objects]);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((previous) => ({ ...previous, [groupId]: !previous[groupId] }));
  };

  /** 显隐切换：走可撤销命令，隐藏 / 显示都可以回退。 */
  const handleToggleVisibility = (objectId: string) => {
    const result = selectionService.toggleVisibility(objectId);
    if (!result.ok) {
      setStatusMessage(result.errors.join('；'), 'warning');
    }
  };

  /**
   * 选择对象。
   *
   * 按住 Ctrl（或 Command）点击表示追加第二个选择对象，
   * 布尔运算需要同时选中两个对象。
   */
  const handleSelect = (event: React.MouseEvent, objectId: string) => {
    if (event.ctrlKey || event.metaKey) {
      selectSecondaryObject(objectId);
      return;
    }
    selectObject(objectId);
  };

  /** 双击草图打开二维编辑器。 */
  const handleOpenSketch = (object: ModelObject) => {
    if (!isSketchObject(object)) {
      return;
    }
    openSketchEditor(object.id);
  };

  /** 依赖关系提示：特征依赖草图，实体依赖布尔来源或 STEP 文件。 */
  const dependencyText = (object: ModelObject): string | null => {
    if (isFeatureObject(object)) {
      const sketch = document.objects.find((item) => item.id === object.feature.sketchId);
      return sketch ? `基于「${sketch.name}」` : '依赖的草图已删除';
    }
    if (isSolidObject(object)) {
      const source = object.solid;
      if (source.type === 'boolean') {
        const first = document.objects.find((item) => item.id === source.firstObjectId);
        const second = document.objects.find((item) => item.id === source.secondObjectId);
        return `${first?.name ?? '已删除'} ${BOOLEAN_OPERATION_LABELS[source.operation]} ${
          second?.name ?? '已删除'
        }`;
      }
      return `STEP 导入：${source.fileName}`;
    }
    if (isSketchObject(object)) {
      const count = listDependents(object.id, document.objects).length;
      return count > 0 ? `${count} 个特征依赖此草图` : null;
    }
    return null;
  };

  return (
    <div className="em-panel em-model-tree" data-testid="model-tree">
      <div className="em-panel__header">
        <span className="em-panel__title">模型树</span>
        <span className="em-badge">{document.objects.length} 个对象</span>
      </div>
      <div className="em-panel__content em-scrollbar">
        <ul className="em-tree" role="tree" aria-label="模型树">
          <li role="none">
            <div className="em-tree__node em-tree__node--root">
              <FolderTree size={14} className="em-tree__icon" />
              <span className="em-tree__label">{document.name}</span>
            </div>
            <ul role="group" className="em-tree__group">
              {MODEL_TREE_GROUPS.map((group) => {
                const objects = grouped.get(group.id) ?? [];
                const isCollapsed = collapsedGroups[group.id] === true;
                const GroupIcon = GROUP_ICONS[group.id] ?? Box;
                return (
                  <li key={group.id} role="treeitem" aria-expanded={!isCollapsed}>
                    <button
                      type="button"
                      className="em-tree__node em-tree__node--button"
                      onClick={() => toggleGroup(group.id)}
                    >
                      {isCollapsed ? (
                        <ChevronRight size={12} className="em-tree__chevron" />
                      ) : (
                        <ChevronDown size={12} className="em-tree__chevron" />
                      )}
                      <GroupIcon size={14} className="em-tree__icon" />
                      <span className="em-tree__label">{group.label}</span>
                      <span className="em-tree__count">{objects.length}</span>
                    </button>
                    {isCollapsed ? null : (
                      <ul role="group" className="em-tree__group">
                        {objects.length === 0 ? (
                          <li className="em-tree__placeholder">（空）</li>
                        ) : (
                          objects.map((object) => {
                            const Icon = objectIcon(object);
                            const dependency = dependencyText(object);
                            return (
                              <li
                                key={object.id}
                                role="treeitem"
                                aria-selected={object.id === selectedObjectId}
                              >
                                <div className="em-tree__row">
                                  <button
                                    type="button"
                                    className={
                                      'em-tree__node em-tree__node--button' +
                                      (object.id === selectedObjectId
                                        ? ' em-tree__node--selected'
                                        : '')
                                    }
                                    title={
                                      isSketchObject(object)
                                        ? '双击打开草图编辑器；按住 Ctrl 点击可作为布尔运算的第二个对象'
                                        : '按住 Ctrl 点击可作为布尔运算的第二个对象'
                                    }
                                    data-testid={'model-tree-item-' + object.id}
                                    onClick={(event) => handleSelect(event, object.id)}
                                    onDoubleClick={() => handleOpenSketch(object)}
                                  >
                                    <Icon size={13} className="em-tree__icon" />
                                    <span className="em-tree__label">{object.name}</span>
                                    {object.id === secondarySelectedObjectId ? (
                                      <span
                                        className="em-tree__badge"
                                        data-testid={'model-tree-secondary-' + object.id}
                                      >
                                        次选
                                      </span>
                                    ) : null}
                                  </button>
                                  <button
                                    type="button"
                                    className="em-tree__visibility"
                                    title={object.visible ? '隐藏对象' : '显示对象'}
                                    aria-label={(object.visible ? '隐藏 ' : '显示 ') + object.name}
                                    aria-pressed={object.visible}
                                    data-testid={'model-tree-visibility-' + object.id}
                                    onClick={() => handleToggleVisibility(object.id)}
                                  >
                                    {object.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                                  </button>
                                </div>
                                {dependency ? (
                                  <p className="em-tree__dependency">{dependency}</p>
                                ) : null}
                              </li>
                            );
                          })
                        )}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        </ul>
        {document.objects.length === 0 ? (
          <p className="em-empty-hint">
            当前工程还没有模型对象。
            <br />
            用工具栏的「长方体 / 球体 / 圆柱体 / 圆锥体」创建第一个模型。
          </p>
        ) : null}
      </div>
    </div>
  );
}
