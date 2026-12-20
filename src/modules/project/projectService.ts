/**
 * 工程持久化应用服务。
 *
 * 界面层（菜单、工具栏、快捷键、关闭确认）只能通过本服务读写工程文件，
 * 不得直接调用 IPC 或操作文件系统。
 *
 * 关键约定：
 * - 保存采用主进程的原子写入，失败时旧文件保持完整；
 * - 自动保存写入用户数据目录的副本，绝不覆盖用户手动保存的文件；
 * - 打开工程先解析、再迁移、最后校验，任何一步失败都保持当前文档不变。
 */

import { loadProjectFile, serializeProjectFile, suggestFileName } from '../../core/project';
import { buildMaterialSnapshots } from '../../core/materials';
import type { AutosaveMeta, RecentProjectEntry } from '../../core/project/schema';
import { getProjectBridge } from '../../core/ipc/bridge';
import { useDocumentStore } from '../../stores/documentStore';
import { historyService } from '../history/historyService';
import { useProjectStore, type RecoveryCandidate } from '../../stores/projectStore';
import { logAppError, type AppErrorCode } from '../../core/errors/appError';

/** 工程操作结果。 */
export interface ProjectOperationResult {
  ok: boolean;
  /** 失败原因，成功时为空数组。 */
  errors: string[];
  /** 失败归类（1.0.1 错误处理规范）：工程 IO / 格式错误。 */
  errorCode?: Extract<AppErrorCode, 'PROJECT_IO_ERROR' | 'PROJECT_FORMAT_ERROR'>;
  /** 提示文案，供状态栏直接使用。 */
  message?: string;
}

function fail(errors: string[]): ProjectOperationResult {
  return { ok: false, errors };
}

function failWithCode(
  errors: string[],
  errorCode: NonNullable<ProjectOperationResult['errorCode']>,
): ProjectOperationResult {
  logAppError('project', new Error(errors.join('；')), { code: errorCode });
  return { ok: false, errors, errorCode };
}

function ok(message: string): ProjectOperationResult {
  return { ok: true, errors: [], message };
}

/** 未保存更改的处理结果。 */
export type UnsavedOutcome = 'proceed' | 'cancel';

export const projectService = {
  /** 当前工程是否已经关联磁盘文件。 */
  hasFilePath(): boolean {
    return useDocumentStore.getState().currentFilePath !== null;
  },

  /** 新建空白工程；当前工程不会保留。 */
  newProject(name = '未命名工程'): ProjectOperationResult {
    useDocumentStore.getState().resetDocument(name);
    useProjectStore.getState().setCreatedAt(new Date().toISOString());
    // 换掉了整个文档，旧的撤销步骤不再适用，历史栈随之清空。
    historyService.clear();
    return ok(`已新建工程「${name}」`);
  },

  /** 保存当前工程；尚未保存过时先弹出「另存为」。 */
  async save(): Promise<ProjectOperationResult> {
    const currentPath = useDocumentStore.getState().currentFilePath;
    if (!currentPath) {
      return projectService.saveAs();
    }
    return projectService.writeTo(currentPath);
  },

  /** 另存为新文件。 */
  async saveAs(): Promise<ProjectOperationResult> {
    const bridge = getProjectBridge();
    if (!bridge) {
      return fail(['当前环境不支持保存工程（浏览器预览模式）']);
    }
    const document = useDocumentStore.getState().document;
    const dialog = await bridge.saveDialog(suggestFileName(document.name));
    if (dialog.canceled || !dialog.filePath) {
      return { ok: false, errors: [], message: '已取消保存' };
    }
    return projectService.writeTo(dialog.filePath);
  },

  /**
   * 把当前文档写入指定路径。
   *
   * 写入成功后清除未保存标记并登记最近工程；
   * 写入失败时旧文件保持完整，文档状态不变。
   */
  async writeTo(filePath: string): Promise<ProjectOperationResult> {
    const bridge = getProjectBridge();
    if (!bridge) {
      return fail(['当前环境不支持保存工程（浏览器预览模式）']);
    }
    const state = useDocumentStore.getState();
    const content = serializeProjectFile(state.document, {
      createdAt: useProjectStore.getState().createdAt,
      // 阶段 7：把实际用到的材料写入工程，保证工程自包含且结果可复现。
      materials: buildMaterialSnapshots(state.document.objects, state.document.materials ?? []),
    });
    const result = await bridge.writeFile(filePath, content);
    if (!result.ok) {
      return failWithCode([result.error ?? '保存失败'], 'PROJECT_IO_ERROR');
    }
    state.markSaved(filePath);
    // 改动已经落盘，自动保存副本不再需要。
    await bridge.clearAutosave(state.document.projectId).catch(() => undefined);
    await projectService.registerRecent(filePath, state.document.name);
    return ok(`已保存到 ${filePath}`);
  },

  /** 打开工程：弹出文件选择框后载入。 */
  async open(): Promise<ProjectOperationResult> {
    const bridge = getProjectBridge();
    if (!bridge) {
      return fail(['当前环境不支持打开工程（浏览器预览模式）']);
    }
    const dialog = await bridge.openDialog();
    if (dialog.canceled || !dialog.filePath) {
      return { ok: false, errors: [], message: '已取消打开' };
    }
    return projectService.openPath(dialog.filePath);
  },

  /** 打开指定路径的工程文件。 */
  async openPath(filePath: string): Promise<ProjectOperationResult> {
    const bridge = getProjectBridge();
    if (!bridge) {
      return fail(['当前环境不支持打开工程（浏览器预览模式）']);
    }
    const read = await bridge.readFile(filePath);
    if (!read.ok || read.content === undefined) {
      return failWithCode([read.error ?? '读取工程文件失败'], 'PROJECT_IO_ERROR');
    }
    const result = projectService.loadContent(read.content, filePath);
    if (!result.ok) {
      return result;
    }
    await projectService.registerRecent(filePath, useDocumentStore.getState().document.name);
    return result;
  },

  /**
   * 从工程文件文本载入文档。
   *
   * 解析、迁移或校验任一环节失败时，当前文档保持不变。
   */
  loadContent(raw: string, filePath: string | null): ProjectOperationResult {
    const loaded = loadProjectFile(raw);
    if (!loaded.ok || !loaded.document) {
      return failWithCode(loaded.errors, 'PROJECT_FORMAT_ERROR');
    }
    useDocumentStore.getState().loadDocument(loaded.document, filePath);
    useProjectStore
      .getState()
      .setCreatedAt(loaded.file?.manifest.createdAt ?? new Date().toISOString());
    // 打开的工程与当前历史无关，历史栈清空避免误撤销到别的工程的状态。
    historyService.clear();
    const migrationNote =
      loaded.applied.length > 0 ? `（已迁移：${loaded.applied.join('、')}）` : '';
    return ok(`已载入工程「${loaded.document.name}」${migrationNote}`);
  },

  /** 读取最近工程列表并同步到界面状态。 */
  async refreshRecent(): Promise<void> {
    const bridge = getProjectBridge();
    if (!bridge) {
      return;
    }
    const list = await bridge.listRecent().catch(() => [] as RecentProjectEntry[]);
    useProjectStore.getState().setRecentProjects(list);
  },

  /** 把工程登记到最近列表。 */
  async registerRecent(filePath: string, name: string): Promise<void> {
    const bridge = getProjectBridge();
    if (!bridge) {
      return;
    }
    const entry: RecentProjectEntry = {
      path: filePath,
      name,
      openedAt: new Date().toISOString(),
    };
    const list = await bridge.addRecent(entry).catch(() => [] as RecentProjectEntry[]);
    useProjectStore.getState().setRecentProjects(list);
  },

  /** 清空最近工程列表。 */
  async clearRecent(): Promise<void> {
    const bridge = getProjectBridge();
    if (!bridge) {
      return;
    }
    const list = await bridge.clearRecent().catch(() => [] as RecentProjectEntry[]);
    useProjectStore.getState().setRecentProjects(list);
  },

  /**
   * 自动保存。
   *
   * 写入用户数据目录下的独立副本，不会覆盖用户手动保存的文件。
   */
  async autosave(): Promise<ProjectOperationResult> {
    const bridge = getProjectBridge();
    if (!bridge) {
      return fail(['当前环境不支持自动保存（浏览器预览模式）']);
    }
    const state = useDocumentStore.getState();
    if (!state.dirty) {
      return ok('没有需要自动保存的修改');
    }
    const content = serializeProjectFile(state.document, {
      createdAt: useProjectStore.getState().createdAt,
      materials: buildMaterialSnapshots(state.document.objects, state.document.materials ?? []),
    });
    const meta: AutosaveMeta = {
      projectId: state.document.projectId,
      projectName: state.document.name,
      filePath: state.currentFilePath,
    };
    const result = await bridge.writeAutosave(content, meta);
    if (!result.ok) {
      return fail([result.error ?? '自动保存失败']);
    }
    return ok('已自动保存');
  },

  /** 检查是否存在可恢复的自动保存内容。 */
  async checkRecovery(): Promise<RecoveryCandidate | null> {
    const bridge = getProjectBridge();
    if (!bridge) {
      return null;
    }
    const result = await bridge.readAutosave().catch(() => null);
    if (!result || !result.ok || !result.available || !result.content || !result.meta) {
      return null;
    }
    return {
      content: result.content,
      meta: result.meta,
      savedAt: result.savedAt ?? '',
    };
  },

  /** 恢复自动保存内容；恢复后仍属于未保存修改，等待用户手动保存。 */
  restoreRecovery(candidate: RecoveryCandidate): ProjectOperationResult {
    const result = projectService.loadContent(candidate.content, candidate.meta.filePath);
    if (!result.ok) {
      return result;
    }
    useDocumentStore.getState().markDirty();
    void getProjectBridge()?.clearAutosave(candidate.meta.projectId);
    return ok(`已恢复「${candidate.meta.projectName}」的自动保存内容`);
  },

  /** 放弃自动保存内容。 */
  async discardRecovery(candidate: RecoveryCandidate): Promise<void> {
    await getProjectBridge()?.clearAutosave(candidate.meta.projectId);
  },

  /**
   * 未保存更改确认。
   *
   * 返回 proceed 表示可以继续执行原操作，cancel 表示必须中止。
   * 用户选择保存但保存失败（或取消保存对话框）时一律中止，避免丢数据。
   */
  async confirmUnsavedChanges(): Promise<UnsavedOutcome> {
    const state = useDocumentStore.getState();
    if (!state.dirty) {
      return 'proceed';
    }
    const bridge = getProjectBridge();
    if (!bridge) {
      // 浏览器预览模式没有文件可保存，直接继续即可。
      return 'proceed';
    }
    const decision = await bridge.confirmUnsavedChanges(state.document.name);
    if (decision === 'cancel') {
      return 'cancel';
    }
    if (decision === 'save') {
      const saved = await projectService.save();
      if (!saved.ok) {
        return 'cancel';
      }
    }
    return 'proceed';
  },
};
