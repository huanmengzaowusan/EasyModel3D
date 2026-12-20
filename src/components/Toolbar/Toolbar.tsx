import { getCommand, PLANNED_BADGE_TEXT, type CommandId } from '../../core/commands/registry';
import { useUiStore } from '../../stores/uiStore';
import { TOOLBAR_GROUPS, type ToolbarItemConfig } from './toolbarConfig';
import './Toolbar.css';

export interface ToolbarProps {
  onCommand: (commandId: CommandId) => void;
}

export function Toolbar({ onCommand }: ToolbarProps) {
  const activeTool = useUiStore((state) => state.activeTool);
  const setActiveTool = useUiStore((state) => state.setActiveTool);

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
  onCommand: (commandId: CommandId) => void;
  onSelectTool: (tool: NonNullable<ToolbarItemConfig['tool']>) => void;
}

function ToolbarButton({ item, isActive, onCommand, onSelectTool }: ToolbarButtonProps) {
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
  const enabled = command.status === 'implemented';
  return (
    <button
      type="button"
      className={'em-toolbar__button' + (enabled ? '' : ' em-toolbar__button--disabled')}
      aria-disabled={!enabled}
      data-tooltip={
        enabled
          ? command.description
          : command.description + '（预计 ' + command.phase + ' 实现，当前不可用）'
      }
      onClick={() => {
        if (enabled) {
          onCommand(item.commandId!);
        }
      }}
    >
      <Icon size={16} />
      <span className="em-toolbar__label">{item.label}</span>
      {enabled ? null : <span className="em-toolbar__badge">{PLANNED_BADGE_TEXT}</span>}
    </button>
  );
}
