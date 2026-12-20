import { useCallback, useState } from 'react';
import { AboutDialog } from '../components/common/AboutDialog';
import { ShortcutsDialog } from '../components/common/ShortcutsDialog';
import { AppLayout } from '../components/Layout/AppLayout';
import { MenuBar } from '../components/MenuBar/MenuBar';
import { Toolbar } from '../components/Toolbar/Toolbar';
import type { CommandId } from '../core/commands/registry';
import { getDesktopBridge } from '../core/ipc/bridge';
import { useUiStore } from '../stores/uiStore';

type DialogKind = 'about' | 'shortcuts' | null;

export function App() {
  const theme = useUiStore((state) => state.theme);
  const toggleTree = useUiStore((state) => state.toggleTree);
  const toggleProperties = useUiStore((state) => state.toggleProperties);
  const resetLayout = useUiStore((state) => state.resetLayout);
  const toggleTheme = useUiStore((state) => state.toggleTheme);
  const [dialog, setDialog] = useState<DialogKind>(null);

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
          setDialog('about');
          break;
        case 'help.shortcuts':
          setDialog('shortcuts');
          break;
        default:
          console.warn('该命令尚未实现：', commandId);
      }
    },
    [resetLayout, toggleProperties, toggleTheme, toggleTree],
  );

  return (
    <div className="em-app" data-theme={theme} data-testid="app-root">
      <MenuBar onCommand={runCommand} />
      <Toolbar onCommand={runCommand} />
      <AppLayout />
      {dialog === 'about' ? <AboutDialog onClose={() => setDialog(null)} /> : null}
      {dialog === 'shortcuts' ? <ShortcutsDialog onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
