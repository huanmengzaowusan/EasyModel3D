import { useEffect, useRef, useState } from 'react';
import { describeUnavailableReason, isCommandAvailable } from '../../core/commands/availability';
import { getCommand, PLANNED_BADGE_TEXT, type CommandId } from '../../core/commands/registry';
import { isSketchObject } from '../../core/types/document';
import { selectSelectedObject, useDocumentStore } from '../../stores/documentStore';
import { useHistoryStore } from '../../stores/historyStore';
import { useProjectStore } from '../../stores/projectStore';
import { MENUS, type MenuItemConfig } from './menuConfig';
import './MenuBar.css';

export interface MenuBarProps {
  onCommand: (commandId: CommandId) => void;
  /** 打开最近工程列表中的某个工程。 */
  onOpenRecent: (filePath: string) => void;
}

/** 把 ISO 时间格式化为「MM-DD HH:mm」，避免依赖地区设置导致显示不稳定。 */
function formatOpenedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
}

export function MenuBar({ onCommand, onOpenRecent }: MenuBarProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (openMenuId === null) {
      return undefined;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpenMenuId(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuId(null);
        // 阻止默认行为，避免全局快捷键同时触发「清除选择」。
        event.preventDefault();
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId]);

  const handleSelect = (commandId: CommandId) => {
    setOpenMenuId(null);
    onCommand(commandId);
  };

  const handleOpenRecent = (filePath: string) => {
    setOpenMenuId(null);
    onOpenRecent(filePath);
  };

  return (
    <div className="em-menubar" ref={containerRef} role="menubar" aria-label="主菜单">
      <span className="em-menubar__brand">EasyModel 3D</span>
      <ul className="em-menubar__list">
        {MENUS.map((menu) => {
          const isOpen = openMenuId === menu.id;
          return (
            <li key={menu.id} className="em-menubar__item">
              <button
                type="button"
                role="menuitem"
                aria-haspopup="true"
                aria-expanded={isOpen}
                className={'em-menubar__trigger' + (isOpen ? ' em-menubar__trigger--open' : '')}
                onClick={() => setOpenMenuId(isOpen ? null : menu.id)}
                onMouseEnter={() => {
                  if (openMenuId !== null) {
                    setOpenMenuId(menu.id);
                  }
                }}
              >
                {menu.label}
              </button>
              {isOpen ? (
                <ul className="em-menu" role="menu" aria-label={menu.label}>
                  <MenuItems
                    items={menu.items}
                    onSelect={handleSelect}
                    onOpenRecent={handleOpenRecent}
                  />
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

interface MenuItemsProps {
  items: MenuItemConfig[];
  onSelect: (commandId: CommandId) => void;
  onOpenRecent: (filePath: string) => void;
}

function MenuItems({ items, onSelect, onOpenRecent }: MenuItemsProps) {
  const recentProjects = useProjectStore((state) => state.recentProjects);
  // 撤销 / 重做的可用状态来自历史栈。
  const canUndo = useHistoryStore((state) => state.canUndo);
  const canRedo = useHistoryStore((state) => state.canRedo);
  // 选中状态决定草图类与布尔类命令是否可用。
  const selectedObject = useDocumentStore(selectSelectedObject);
  const availability = {
    canUndo,
    canRedo,
    hasSelection: selectedObject !== null,
    hasSketchSelection: selectedObject !== null && isSketchObject(selectedObject),
  };

  return (
    <>
      {items.map((item, index) => {
        if (item.type === 'separator') {
          return <li key={'separator-' + index} className="em-menu__separator" role="separator" />;
        }
        if (item.type === 'recent-projects') {
          return (
            <li key="recent-projects" role="none" className="em-menu__recent">
              <span className="em-menu__recent-title">最近工程</span>
              {recentProjects.length === 0 ? (
                <span className="em-menu__recent-empty" data-testid="menu-recent-empty">
                  （暂无记录）
                </span>
              ) : (
                recentProjects.map((entry) => (
                  <button
                    key={entry.path}
                    type="button"
                    role="menuitem"
                    className="em-menu__item"
                    title={entry.path}
                    data-testid={'menu-recent-' + entry.path}
                    onClick={() => onOpenRecent(entry.path)}
                  >
                    <span className="em-menu__item-label em-menu__recent-name">{entry.name}</span>
                    <span className="em-menu__item-shortcut">{formatOpenedAt(entry.openedAt)}</span>
                  </button>
                ))
              )}
            </li>
          );
        }
        const command = getCommand(item.commandId);
        const enabled = isCommandAvailable(item.commandId, availability);
        const unavailableReason = describeUnavailableReason(item.commandId, availability);
        return (
          <li key={item.commandId} role="none">
            <button
              type="button"
              role="menuitem"
              aria-disabled={!enabled}
              disabled={!enabled}
              className={'em-menu__item' + (enabled ? '' : ' em-menu__item--disabled')}
              onClick={() => {
                if (enabled) {
                  onSelect(item.commandId);
                }
              }}
              title={
                enabled
                  ? command.description
                  : unavailableReason ||
                    command.description + '（预计 ' + command.phase + ' 实现，当前不可用）'
              }
            >
              <span className="em-menu__item-label">{command.label}</span>
              {command.shortcut ? (
                <span className="em-menu__item-shortcut">{command.shortcut}</span>
              ) : null}
              {enabled ? null : (
                <span className="em-badge em-menu__item-badge">{PLANNED_BADGE_TEXT}</span>
              )}
            </button>
          </li>
        );
      })}
    </>
  );
}
