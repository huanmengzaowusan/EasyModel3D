import { listCommands } from '../../core/commands/registry';
import { Modal } from './Modal';

export interface ShortcutsDialogProps {
  onClose: () => void;
}

export function ShortcutsDialog({ onClose }: ShortcutsDialogProps) {
  const shortcuts = listCommands().filter((command) => command.shortcut);

  return (
    <Modal
      title="键盘快捷键"
      onClose={onClose}
      footer={
        <button type="button" className="em-button em-button--primary" onClick={onClose}>
          关闭
        </button>
      }
    >
      <table className="em-shortcuts">
        <thead>
          <tr>
            <th scope="col">快捷键</th>
            <th scope="col">命令</th>
            <th scope="col">状态</th>
          </tr>
        </thead>
        <tbody>
          {shortcuts.map((command) => (
            <tr key={command.id}>
              <td className="em-mono">{command.shortcut}</td>
              <td>{command.label}</td>
              <td>
                {command.status === 'implemented' ? (
                  <span className="em-badge">已实现</span>
                ) : (
                  <span className="em-badge">预计 {command.phase}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}
