import { useCallback } from 'react';
import { AboutDialog } from '../components/common/AboutDialog';
import { ShortcutsDialog } from '../components/common/ShortcutsDialog';
import { AppLayout } from '../components/Layout/AppLayout';
import { MenuBar } from '../components/MenuBar/MenuBar';
import { Toolbar } from '../components/Toolbar/Toolbar';
import type { CommandId } from '../core/commands/registry';
import { useKeyboardShortcuts } from '../core/commands/useKeyboardShortcuts';
import { getPrimitiveSpec } from '../core/modeling/primitiveSpecs';
import type { PrimitiveType } from '../core/types/document';
import { getDesktopBridge } from '../core/ipc/bridge';
import { modelingService } from '../modules/modeling/modelingService';
import { selectionService, type EditingResult } from '../modules/selection/selectionService';
import { viewportController } from '../modules/viewport/viewportController';
import { useDocumentStore } from '../stores/documentStore';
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
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);

  /** 视图类命令统一反馈：成功用绿色提示，失败用警告色提示。 */
  const reportViewportResult = useCallback(
    (ok: boolean, successMessage: string, failureMessage: string) => {
      setStatusMessage(ok ? successMessage : failureMessage, ok ? 'success' : 'warning');
    },
    [setStatusMessage],
  );

  /** 编辑类命令统一反馈：成功用绿色提示，失败用警告色提示。 */
  const reportEditingResult = useCallback(
    (result: EditingResult): boolean => {
      if (result.ok) {
        if (result.message) {
          setStatusMessage(result.message, 'success');
        }
        return true;
      }
      setStatusMessage(result.errors.join('；'), 'warning');
      return false;
    },
    [setStatusMessage],
  );

  /** 建模命令统一入口：只调用建模服务，不直接接触文档或三维场景。 */
  const runModelingCommand = useCallback(
    (type: PrimitiveType) => {
      const result = modelingService.createPrimitive(type);
      if (!result.ok || !result.object) {
        setStatusMessage('创建失败：' + result.errors.join('；'), 'warning');
        return;
      }
      setStatusMessage(`已创建${getPrimitiveSpec(type).label}：${result.object.name}`, 'success');
      // 新对象可能落在当前视野之外，创建后自动适配模型范围。
      viewportController.fitModel();
    },
    [setStatusMessage],
  );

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
        case 'view.resetCamera':
          reportViewportResult(
            viewportController.resetView(),
            '视角已重置',
            '视口尚未就绪，无法重置视角',
          );
          break;
        case 'view.fitModel':
          reportViewportResult(
            viewportController.fitModel(),
            '视图已适配模型',
            '视口尚未就绪，无法适配模型',
          );
          break;
        case 'view.toggleGrid': {
          const result = viewportController.toggleGrid();
          reportViewportResult(
            result.ok,
            result.visible ? '已显示网格辅助线' : '已隐藏网格辅助线',
            '视口尚未就绪，无法切换网格',
          );
          break;
        }
        case 'view.toggleAxes': {
          const result = viewportController.toggleAxes();
          reportViewportResult(
            result.ok,
            result.visible ? '已显示坐标轴' : '已隐藏坐标轴',
            '视口尚未就绪，无法切换坐标轴',
          );
          break;
        }
        case 'edit.delete': {
          reportEditingResult(selectionService.deleteSelected());
          break;
        }
        case 'edit.duplicate': {
          const selectedId = useDocumentStore.getState().selectedObjectId;
          if (!selectedId) {
            setStatusMessage('未选中对象，无法复制', 'warning');
            break;
          }
          const result = modelingService.duplicate(selectedId);
          if (!result.ok || !result.object) {
            setStatusMessage('复制失败：' + result.errors.join('；'), 'warning');
            break;
          }
          setStatusMessage(`已复制为 ${result.object.name}`, 'success');
          viewportController.fitModel();
          break;
        }
        case 'edit.clearSelection': {
          selectionService.clear();
          break;
        }
        case 'model.box':
          runModelingCommand('box');
          break;
        case 'model.sphere':
          runModelingCommand('sphere');
          break;
        case 'model.cylinder':
          runModelingCommand('cylinder');
          break;
        case 'model.cone':
          runModelingCommand('cone');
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
    [
      openDialog,
      reportEditingResult,
      reportViewportResult,
      resetLayout,
      runModelingCommand,
      setStatusMessage,
      toggleProperties,
      toggleTheme,
      toggleTree,
    ],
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
