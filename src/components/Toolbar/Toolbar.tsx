import { isCommandAvailable, describeUnavailableReason } from '../../core/commands/availability';
import { getCommand, PLANNED_BADGE_TEXT, type CommandId } from '../../core/commands/registry';
import { isSketchObject } from '../../core/types/document';
import { selectSelectedObject, useDocumentStore } from '../../stores/documentStore';
import { useHistoryStore } from '../../stores/historyStore';
import { useUiStore } from '../../stores/uiStore';
import { TOOLBAR_GROUPS, type ToolbarItemConfig } from './toolbarConfig';
import './Toolbar.css';

export interface ToolbarProps {
  onCommand: (commandId: CommandId) => void;
}

export function Toolbar({ onCommand }: ToolbarProps) {
  const activeTool = useUiStore((state) => state.activeTool);
  const setActiveTool = useUiStore((state) => state.setActiveTool);
  // 撤销 / 重做的可用状态来自历史栈，快照变化时按钮实时启用或禁用。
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
    <div className="em-toolbar" role="toolbar" aria-label="工具栏" data-testid="toolbar">
      {TOOLBAR_GROUPS.map((group, groupIndex) => (
        <div className="em-toolbar__group" key={group.id}>
          {groupIndex > 0 ? <span className="em-toolbar__divider" aria-hidden="true" /> : null}
          {group.items.map((item) => (
            <ToolbarButton
              key={item.id}
              item={item}
              isActive={item.kind === 'tool' && item.tool === activeTool}
              availability={availability}
              onCommand={onCommand}
              onSelectTool={setActiveTool}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

interface ToolbarButtonProps {
  item: ToolbarItemConfig;
  isActive: boolean;
  availability: { canUndo: boolean; canRedo: boolean };
  onCommand: (commandId: CommandId) => void;
  onSelectTool: (tool: NonNullable<ToolbarItemConfig['tool']>) => void;
}

function ToolbarButton({
  item,
  isActive,
  availability,
  onCommand,
  onSelectTool,
}: ToolbarButtonProps) {
  const Icon = item.icon;

  if (item.kind === 'tool') {
    const tool = item.tool!;
    return (
      <button
        type="button"
        className={'em-toolbar__button' + (isActive ? ' em-toolbar__button--active' : '')}
        aria-pressed={isActive}
        data-tooltip={item.label + '（已实现）'}
        onClick={() => onSelectTool(tool)}
      >
        <Icon size={16} />
        <span className="em-toolbar__label">{item.label}</span>
      </button>
    );
  }

  const command = getCommand(item.commandId!);
  const enabled = isCommandAvailable(item.commandId!, availability);
  const unavailableReason = describeUnavailableReason(item.commandId!, availability);
  return (
    <button
      type="button"
      className={'em-toolbar__button' + (enabled ? '' : ' em-toolbar__button--disabled')}
      aria-disabled={!enabled}
      disabled={!enabled}
      data-testid={'toolbar-' + item.id}
      data-tooltip={
        enabled
          ? command.description
          : unavailableReason ||
            command.description + '（预计 ' + command.phase + ' 实现，当前不可用）'
      }
      onClick={() => {
        if (enabled) {
          onCommand(item.commandId!);
        }
      }}
    >
      <Icon size={16} />
      <span className="em-toolbar__label">{item.label}</span>
      {enabled || command.status === 'implemented' ? null : (
        <span className="em-toolbar__badge">{PLANNED_BADGE_TEXT}</span>
      )}
    </button>
  );
}
