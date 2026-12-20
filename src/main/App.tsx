import { useCallback } from 'react';
import { AboutDialog } from '../components/common/AboutDialog';
import { ShortcutsDialog } from '../components/common/ShortcutsDialog';
import { AppLayout } from '../components/Layout/AppLayout';
import { MenuBar } from '../components/MenuBar/MenuBar';
import { Toolbar } from '../components/Toolbar/Toolbar';
import type { CommandId } from '../core/commands/registry';
import { useKeyboardShortcuts } from '../core/commands/useKeyboardShortcuts';
import { getDesktopBridge } from '../core/ipc/bridge';
import { useUiStore } from '../stores/uiStore';

export function App() {
  const theme = useUiStore((state) => state.theme);
  const activeDialog = useUiStore((state) => state.activeDialog);
  const toggleTree = useUiStore((state) => state.toggleTree);
  const toggleProperties = useUiStore((state) => state.toggleProperties);
  const resetLayout = useUiStore((state) => state.resetLayout);
  const toggleTheme = useUiStore((state) => state.toggleTheme);
  const openDialog = useUiStore((state) => state.openDialog);
  const closeDialog = useUiStore((state) => state.closeDialog);

  const runCommand = useCallback(
    (commandId: CommandId) => {
      switch (commandId) {
        case 'file.exit':
          void getDesktopBridge()?.window.close();
          break;
        case 'view.toggleTree':
          toggleTree();
          break;
        case 'view.toggleProperties':
          toggleProperties();
          break;
        case 'view.resetLayout':
          resetLayout();
          break;
        case 'view.toggleTheme':
          toggleTheme();
          break;
        case 'help.about':
          openDialog('about');
          break;
        case 'help.shortcuts':
          openDialog('shortcuts');
          break;
        default:
          console.warn('该命令尚未实现：', commandId);
      }
    },
    [openDialog, resetLayout, toggleProperties, toggleTheme, toggleTree],
  );

  useKeyboardShortcuts(runCommand);

  return (
    <div className="em-app" data-theme={theme} data-testid="app-root">
      <MenuBar onCommand={runCommand} />
      <Toolbar onCommand={runCommand} />
      <AppLayout />
      {activeDialog === 'about' ? <AboutDialog onClose={closeDialog} /> : null}
      {activeDialog === 'shortcuts' ? <ShortcutsDialog onClose={closeDialog} /> : null}
    </div>
  );
}
