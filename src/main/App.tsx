import { useCallback, useEffect } from 'react';
import { AboutDialog } from '../components/common/AboutDialog';
import { AnalysisDialog } from '../components/AnalysisDialog/AnalysisDialog';
import { FeatureDialog } from '../components/common/FeatureDialog';
import { MaterialLibraryDialog } from '../components/common/MaterialLibraryDialog';
import { RecoveryDialog } from '../components/common/RecoveryDialog';
import { ResultsDialog } from '../components/ResultsDialog/ResultsDialog';
import { ShortcutsDialog } from '../components/common/ShortcutsDialog';
import { AppLayout } from '../components/Layout/AppLayout';
import { SketchEditor } from '../components/SketchEditor/SketchEditor';
import { MenuBar } from '../components/MenuBar/MenuBar';
import { Toolbar } from '../components/Toolbar/Toolbar';
import type { BooleanOperation } from '../core/cad/types';
import type { CommandId } from '../core/commands/registry';
import { useKeyboardShortcuts } from '../core/commands/useKeyboardShortcuts';
import { cadService } from '../modules/cad/cadService';
import { historyService } from '../modules/history/historyService';
import { getPrimitiveSpec } from '../core/modeling/primitiveSpecs';
import type { PrimitiveType } from '../core/types/document';
import { getDesktopBridge } from '../core/ipc/bridge';
import { modelingService } from '../modules/modeling/modelingService';
import { projectService } from '../modules/project/projectService';
import {
  restoreResultsFromDocument,
  solveAndStore,
  syncResultOverlay,
} from '../modules/simulation/resultService';
import { selectionService, type EditingResult } from '../modules/selection/selectionService';
import { viewportController } from '../modules/viewport/viewportController';
import { useDocumentStore } from '../stores/documentStore';
import { useProjectStore } from '../stores/projectStore';
import { useResultStore } from '../stores/resultStore';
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
  const openFeatureDialog = useUiStore((state) => state.openFeatureDialog);
  const featureRequest = useUiStore((state) => state.featureRequest);
  const openSketchEditor = useUiStore((state) => state.openSketchEditor);
  const sketchEditorObjectId = useUiStore((state) => state.sketchEditorObjectId);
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
    restoreResultsFromDocument();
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
        restoreResultsFromDocument();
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

  /** 新建草图并打开草图编辑器。 */
  const handleCreateSketch = useCallback(() => {
    const result = cadService.createSketch();
    if (!result.ok || !result.value) {
      setStatusMessage('创建草图失败：' + result.errors.join('；'), 'warning');
      return;
    }
    openSketchEditor(result.value.id);
    setStatusMessage(`已创建草图：${result.value.name}`, 'success');
  }, [openSketchEditor, setStatusMessage]);

  /** 打开选中草图的编辑器。 */
  const handleEditSketch = useCallback(() => {
    const state = useDocumentStore.getState();
    const target = state.document.objects.find((object) => object.id === state.selectedObjectId);
    if (!target || target.kind !== 'sketch') {
      setStatusMessage('请先选中一张草图', 'warning');
      return;
    }
    openSketchEditor(target.id);
  }, [openSketchEditor, setStatusMessage]);

  /** 由草图创建拉伸 / 旋转特征：先打开参数对话框，确认后才生成。 */
  const handleCreateFeature = useCallback(
    (type: 'extrude' | 'revolve') => {
      const state = useDocumentStore.getState();
      const target = state.document.objects.find((object) => object.id === state.selectedObjectId);
      if (!target || target.kind !== 'sketch') {
        setStatusMessage('请先选中一张草图', 'warning');
        return;
      }
      openFeatureDialog({ sketchId: target.id, type });
    },
    [openFeatureDialog, setStatusMessage],
  );

  /** 布尔运算：主选对象与 Ctrl 选中的第二个对象。 */
  const handleBooleanOperation = useCallback(
    async (operation: BooleanOperation) => {
      const state = useDocumentStore.getState();
      const firstId = state.selectedObjectId;
      const secondId = state.secondarySelectedObjectId;
      if (!firstId || !secondId) {
        setStatusMessage(
          '布尔运算需要两个对象：先选中主对象，再按住 Ctrl 选中第二个对象',
          'warning',
        );
        return;
      }
      setStatusMessage('正在准备几何内核…', 'idle');
      const result = await cadService.booleanOperation(operation, firstId, secondId);
      if (!result.ok || !result.value) {
        setStatusMessage(result.errors.join('；'), 'warning');
        return;
      }
      setStatusMessage(result.message ?? '布尔运算完成', 'success');
      viewportController.fitModel();
    },
    [setStatusMessage],
  );

  /** 导入 STEP 文件。 */
  const handleImportStep = useCallback(async () => {
    setStatusMessage('正在准备几何内核…', 'idle');
    const result = await cadService.importStep();
    if (!result.ok) {
      setStatusMessage(result.errors.join('；'), 'warning');
      return;
    }
    setStatusMessage(result.message ?? 'STEP 导入完成', 'success');
    viewportController.fitModel();
  }, [setStatusMessage]);

  /** 导出选中对象为 STEP 文件。 */
  const handleExportStep = useCallback(async () => {
    const state = useDocumentStore.getState();
    const target = state.document.objects.find((object) => object.id === state.selectedObjectId);
    if (!target) {
      setStatusMessage('请先选中要导出的对象', 'warning');
      return;
    }
    setStatusMessage('正在准备几何内核…', 'idle');
    const result = await cadService.exportStep(target.id);
    if (!result.ok) {
      setStatusMessage(result.errors.join('；'), 'warning');
      return;
    }
    setStatusMessage(result.message ?? 'STEP 导出完成', 'success');
  }, [setStatusMessage]);

  /** 运行静力学求解：真实调用 CalculiX，成功后自动打开结果面板。 */
  const handleRunSolve = useCallback(async () => {
    setStatusMessage('正在调用 CalculiX 求解…', 'idle');
    const outcome = await solveAndStore();
    if (!outcome.ok) {
      if (outcome.errorCode === 'SOLVER_CANCELLED') {
        setStatusMessage('求解已取消', 'idle');
        return;
      }
      setStatusMessage(outcome.errors.join('；'), 'warning');
      if (outcome.errors.length === 0 && outcome.warnings.length > 0) {
        setStatusMessage(outcome.warnings.join('；'), 'warning');
      }
      return;
    }
    setStatusMessage(outcome.message ?? '求解完成', 'success');
    openDialog('results');
  }, [openDialog, setStatusMessage]);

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
        case 'model.sketch':
          handleCreateSketch();
          break;
        case 'model.editSketch':
          handleEditSketch();
          break;
        case 'model.extrude':
          handleCreateFeature('extrude');
          break;
        case 'model.revolve':
          handleCreateFeature('revolve');
          break;
        case 'model.booleanUnion':
          void handleBooleanOperation('union');
          break;
        case 'model.cut':
          void handleBooleanOperation('difference');
          break;
        case 'model.booleanIntersection':
          void handleBooleanOperation('intersection');
          break;
        case 'file.importStep':
          void handleImportStep();
          break;
        case 'file.exportStep':
          void handleExportStep();
          break;
        case 'analysis.material':
          openDialog('materials');
          break;
        case 'analysis.mesh':
          openDialog('analysis');
          break;
        case 'analysis.solve':
          void handleRunSolve();
          break;
        case 'analysis.results':
          openDialog('results');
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
      handleBooleanOperation,
      handleClearRecent,
      handleCreateFeature,
      handleCreateSketch,
      handleEditSketch,
      handleExportStep,
      handleImportStep,
      handleNewProject,
      handleOpenProject,
      handleRunSolve,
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

  // 结果状态或模型列表变化时同步云图覆盖层：
  // 结果过期（网格被删 / 重新生成）会自动清除云图。
  const resultField = useResultStore((state) => state.field);
  const resultScale = useResultStore((state) => state.deformationScale);
  const resultVisible = useResultStore((state) => state.overlayVisible);
  const resultData = useResultStore((state) => state.result);
  const objects = useDocumentStore((state) => state.document.objects);
  useEffect(() => {
    syncResultOverlay();
  }, [resultData, resultField, resultScale, resultVisible, objects]);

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
      {activeDialog === 'analysis' ? <AnalysisDialog onClose={closeDialog} /> : null}
      {activeDialog === 'results' ? <ResultsDialog onClose={closeDialog} /> : null}
      {activeDialog === 'feature' && featureRequest ? (
        <FeatureDialog request={featureRequest} onClose={closeDialog} />
      ) : null}
      {sketchEditorObjectId ? <SketchEditor /> : null}
    </div>
  );
}
