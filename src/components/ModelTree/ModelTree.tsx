import { useMemo, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronRight,
  FolderTree,
  Grid3x3,
  Layers,
  Pencil,
  type LucideIcon,
} from 'lucide-react';
import { MODEL_TREE_GROUPS, groupObjectsByKind } from '../../core/types/document';
import { useDocumentStore } from '../../stores/documentStore';
import './ModelTree.css';

const GROUP_ICONS: Record<string, LucideIcon> = {
  solids: Box,
  sketches: Pencil,
  features: Layers,
  meshes: Grid3x3,
};

export function ModelTree() {
  const document = useDocumentStore((state) => state.document);
  const selectedObjectId = useDocumentStore((state) => state.selectedObjectId);
  const selectObject = useDocumentStore((state) => state.selectObject);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const grouped = useMemo(() => groupObjectsByKind(document.objects), [document.objects]);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((previous) => ({ ...previous, [groupId]: !previous[groupId] }));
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
                          objects.map((object) => (
                            <li
                              key={object.id}
                              role="treeitem"
                              aria-selected={object.id === selectedObjectId}
                            >
                              <button
                                type="button"
                                className={
                                  'em-tree__node em-tree__node--button' +
                                  (object.id === selectedObjectId ? ' em-tree__node--selected' : '')
                                }
                                onClick={() => selectObject(object.id)}
                              >
                                <Box size={13} className="em-tree__icon" />
                                <span className="em-tree__label">{object.name}</span>
                              </button>
                            </li>
                          ))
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
            阶段 3 起可从工具栏创建长方体、球体、圆柱体与圆锥体。
          </p>
        ) : null}
      </div>
    </div>
  );
}
