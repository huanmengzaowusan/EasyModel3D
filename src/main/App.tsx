import { useCallback, useEffect } from 'react';
import { AboutDialog } from '../components/common/AboutDialog';
import { MaterialLibraryDialog } from '../components/common/MaterialLibraryDialog';
import { RecoveryDialog } from '../components/common/RecoveryDialog';
import { ShortcutsDialog } from '../components/common/ShortcutsDialog';
import { AppLayout } from '../components/Layout/AppLayout';
import { MenuBar } from '../components/MenuBar/MenuBar';
import { Toolbar } from '../components/Toolbar/Toolbar';
import type { CommandId } from '../core/commands/registry';
import { useKeyboardShortcuts } from '../core/commands/useKeyboardShortcuts';
import { historyService } from '../modules/history/historyService';
import { getPrimitiveSpec } from '../core/modeling/primitiveSpecs';
import type { PrimitiveType } from '../core/types/document';
import { getDesktopBridge } from '../core/ipc/bridge';
import { modelingService } from '../modules/modeling/modelingService';
import { projectService } from '../modules/project/projectService';
import { selectionService, type EditingResult } from '../modules/selection/selectionService';
import { viewportController } from '../modules/viewport/viewportController';
import { useDocumentStore } from '../stores/documentStore';
import { useProjectStore } from '../stores/projectStore';
import { useUiStore } from '../stores/uiStore';

/** 自动保存间隔（毫秒）。 */
const AUTOSAVE_INTERVAL_MS = 60_000;

/** 工程操作结果，与编辑结果结构一致。 */
interface ProjectOutcome {
  ok: boolean;
  errors: string[];
  message?: string;
}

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
  const projectName = useDocumentStore((state) => state.document.name);
  const dirty = useDocumentStore((state) => state.dirty);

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

  /** 工程类命令统一反馈：成功用绿色提示，失败用警告色提示。 */
  const reportProjectResult = useCallback(
    (result: ProjectOutcome) => {
      if (result.ok) {
        if (result.message) {
          setStatusMessage(result.message, 'success');
        }
        return;
      }
      if (result.errors.length > 0) {
        setStatusMessage(result.errors.join('；'), 'warning');
      }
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

  /** 新建工程：存在未保存修改时先确认。 */
  const handleNewProject = useCallback(async () => {
    const outcome = await projectService.confirmUnsavedChanges();
    if (outcome !== 'proceed') {
      setStatusMessage('已取消新建工程', 'idle');
      return;
    }
    reportProjectResult(projectService.newProject());
    viewportController.resetView();
  }, [reportProjectResult, setStatusMessage]);

  /** 打开工程：可指定路径（最近工程列表），否则弹出文件选择框。 */
  const handleOpenProject = useCallback(
    async (filePath?: string) => {
      const outcome = await projectService.confirmUnsavedChanges();
      if (outcome !== 'proceed') {
        setStatusMessage('已取消打开工程', 'idle');
        return;
      }
      const result = filePath
        ? await projectService.openPath(filePath)
        : await projectService.open();
      reportProjectResult(result);
      if (result.ok) {
        viewportController.fitModel();
      }
    },
    [reportProjectResult, setStatusMessage],
  );

  /** 保存工程。 */
  const handleSaveProject = useCallback(async () => {
    reportProjectResult(await projectService.save());
  }, [reportProjectResult]);

  /** 另存为。 */
  const handleSaveProjectAs = useCallback(async () => {
    reportProjectResult(await projectService.saveAs());
  }, [reportProjectResult]);

  /** 清空最近工程列表。 */
  const handleClearRecent = useCallback(async () => {
    await projectService.clearRecent();
    setStatusMessage('已清除最近工程列表', 'success');
  }, [setStatusMessage]);

  /**
   * 关闭前确认。
   *
   * 主进程收到关闭请求时不会直接关窗，而是请渲染进程确认：
   * 有未保存修改时询问用户，保存成功或明确放弃后才真正退出。
   */
  const handleCloseRequest = useCallback(async () => {
    const outcome = await projectService.confirmUnsavedChanges();
    if (outcome !== 'proceed') {
      return;
    }
    await getDesktopBridge()?.window.confirmClose();
  }, []);

  const runCommand = useCallback(
    (commandId: CommandId) => {
      switch (commandId) {
        case 'file.new':
          void handleNewProject();
          break;
        case 'file.open':
          void handleOpenProject();
          break;
        case 'file.save':
          void handleSaveProject();
          break;
        case 'file.saveAs':
          void handleSaveProjectAs();
          break;
        case 'file.clearRecent':
          void handleClearRecent();
          break;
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
        case 'edit.undo': {
          const result = historyService.undo();
          if (!result.ok) {
            setStatusMessage(result.errors.join('；'), 'warning');
            break;
          }
          setStatusMessage(`已撤销：${result.label ?? '上一步操作'}`, 'success');
          break;
        }
        case 'edit.redo': {
          const result = historyService.redo();
          if (!result.ok) {
            setStatusMessage(result.errors.join('；'), 'warning');
            break;
          }
          setStatusMessage(`已重做：${result.label ?? '上一步操作'}`, 'success');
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
        case 'analysis.material':
          openDialog('materials');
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
      handleClearRecent,
      handleNewProject,
      handleOpenProject,
      handleSaveProject,
      handleSaveProjectAs,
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

  // 启动时载入最近工程列表，并检查是否存在可恢复的自动保存副本。
  useEffect(() => {
    void projectService.refreshRecent();
    void projectService.checkRecovery().then((candidate) => {
      if (candidate) {
        useProjectStore.getState().setRecovery(candidate);
        openDialog('recovery');
      }
    });
  }, [openDialog]);

  // 定时自动保存：写入用户数据目录的副本，不会覆盖手动保存的文件。
  useEffect(() => {
    const timer = setInterval(() => {
      void projectService.autosave();
    }, AUTOSAVE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, []);

  // 主进程请求关闭窗口时，先确认未保存的修改。
  useEffect(() => {
    const bridge = getDesktopBridge();
    if (!bridge) {
      return undefined;
    }
    return bridge.window.onCloseRequest(() => {
      void handleCloseRequest();
    });
  }, [handleCloseRequest]);

  // 窗口标题同步工程名与未保存标记。
  useEffect(() => {
    window.document.title = `${projectName}${dirty ? ' *' : ''} - EasyModel 3D`;
  }, [projectName, dirty]);

  return (
    <div className="em-app" data-theme={theme} data-testid="app-root">
      <MenuBar
        onCommand={runCommand}
        onOpenRecent={(filePath) => {
          void handleOpenProject(filePath);
        }}
      />
      <Toolbar onCommand={runCommand} />
      <AppLayout />
      {activeDialog === 'about' ? <AboutDialog onClose={closeDialog} /> : null}
      {activeDialog === 'shortcuts' ? <ShortcutsDialog onClose={closeDialog} /> : null}
      {activeDialog === 'recovery' ? <RecoveryDialog onClose={closeDialog} /> : null}
      {activeDialog === 'materials' ? <MaterialLibraryDialog onClose={closeDialog} /> : null}
    </div>
  );
}
