import { useEffect, useRef, useState } from 'react';
import { getCommand, PLANNED_BADGE_TEXT, type CommandId } from '../../core/commands/registry';
import { MENUS, type MenuItemConfig } from './menuConfig';
import './MenuBar.css';

export interface MenuBarProps {
  onCommand: (commandId: CommandId) => void;
}

export function MenuBar({ onCommand }: MenuBarProps) {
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
                  <MenuItems items={menu.items} onSelect={handleSelect} />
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
}

function MenuItems({ items, onSelect }: MenuItemsProps) {
  return (
    <>
      {items.map((item, index) => {
        if (item.type === 'separator') {
          return <li key={'separator-' + index} className="em-menu__separator" role="separator" />;
        }
        const command = getCommand(item.commandId);
        const enabled = command.status === 'implemented';
        return (
          <li key={item.commandId} role="none">
            <button
              type="button"
              role="menuitem"
              aria-disabled={!enabled}
              className={'em-menu__item' + (enabled ? '' : ' em-menu__item--disabled')}
              onClick={() => {
                if (enabled) {
                  onSelect(item.commandId);
                }
              }}
              title={
                enabled
                  ? command.description
                  : command.description + '（预计 ' + command.phase + ' 实现，当前不可用）'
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
