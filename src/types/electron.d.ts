export {};

/** 渲染进程可见的桌面桥接契约（与 electron/preload.ts 保持一致）。 */
declare global {
  interface Em3dRuntimeInfo {
    appVersion: string;
    platform: string;
    electronVersion: string;
    chromeVersion: string;
    nodeVersion: string;
  }

  /** 最近工程列表条目。 */
  interface Em3dRecentProject {
    path: string;
    name: string;
    openedAt: string;
  }

  /** 自动保存元信息。 */
  interface Em3dAutosaveMeta {
    projectId: string;
    projectName: string;
    filePath: string | null;
  }

  /** 未保存更改的处理选择。 */
  type Em3dUnsavedDecision = 'save' | 'discard' | 'cancel';

  /** 文件读取结果。 */
  interface Em3dFileReadResult {
    ok: boolean;
    content?: string;
    error?: string;
  }

  /** 文件写入结果。 */
  interface Em3dFileWriteResult {
    ok: boolean;
    error?: string;
  }

  /** 自动保存读取结果。 */
  interface Em3dAutosaveReadResult {
    ok: boolean;
    available: boolean;
    content?: string;
    meta?: Em3dAutosaveMeta;
    savedAt?: string;
    error?: string;
  }

  /** 几何内核 wasm 二进制读取结果。 */
  interface Em3dWasmReadResult {
    ok: boolean;
    data?: Uint8Array;
    error?: string;
  }

  /** STEP 导入结果。 */
  interface Em3dStepImportResult {
    ok: boolean;
    canceled: boolean;
    content?: string;
    /** 所选文件的文件名（含扩展名），用于显示来源。 */
    fileName?: string;
    /** 所选文件的完整路径。 */
    filePath?: string;
    error?: string;
  }

  /** STEP 导出结果。 */
  interface Em3dStepExportResult {
    ok: boolean;
    canceled: boolean;
    filePath?: string;
    error?: string;
  }

  /** Gmsh 检测结果（阶段 9）。 */
  interface Em3dGmshCheckResult {
    ok: boolean;
    available: boolean;
    resolvedPath?: string;
    version?: string;
    /** 未安装时的安装指引。 */
    guidance?: string;
    error?: string;
  }

  /** 网格生成请求（阶段 9）。 */
  interface Em3dMeshGenerationRequest {
    /** STEP 文本（由渲染进程几何内核导出）。 */
    stepText: string;
    /** 目标单元尺寸（mm）。 */
    elementSize: number;
    timeoutMs?: number;
    gmshPath?: string;
  }

  /** 网格生成结果（阶段 9）。 */
  interface Em3dMeshGenerationResult {
    ok: boolean;
    /** MSH 2.2 ASCII 文本。 */
    mshText?: string;
    /** gmsh 版本，用于网格对象 generator 字段。 */
    gmshVersion?: string;
    /** 命令日志，失败时用于排查。 */
    log?: string;
    error?: string;
  }

  /** CalculiX 检测结果（阶段 10）。 */
  interface Em3dCalculixCheckResult {
    ok: boolean;
    available: boolean;
    resolvedPath?: string;
    version?: string;
    guidance?: string;
    error?: string;
  }

  /** 求解请求（阶段 10）。 */
  interface Em3dSolveRequest {
    jobId: string;
    jobName: string;
    inpText: string;
    timeoutMs?: number;
    ccxPath?: string;
    keepFiles?: boolean;
  }

  /** 求解结果：返回 solver 原始输出文本，由核心层解析。 */
  interface Em3dSolveResult {
    ok: boolean;
    /** 失败归类：取消 / 超时 / 未检测到 / 运行失败（1.0.1 错误处理规范）。 */
    errorCode?: 'SOLVER_NOT_FOUND' | 'SOLVER_FAILED' | 'SOLVER_TIMEOUT' | 'SOLVER_CANCELLED';
    solverVersion?: string;
    log?: string;
    datText?: string;
    frdText?: string;
    workDir?: string;
    error?: string;
  }

  /** 分析结果导出（CSV / 报告）结果（阶段 11）。 */
  interface Em3dResultExportResult {
    ok: boolean;
    canceled: boolean;
    filePath?: string;
    error?: string;
  }

  interface Em3dBridge {
    app: {
      getInfo(): Promise<Em3dRuntimeInfo>;
    };
    window: {
      minimize(): Promise<void>;
      maximize(): Promise<void>;
      unmaximize(): Promise<void>;
      toggleMaximize(): Promise<void>;
      close(): Promise<void>;
      isMaximized(): Promise<boolean>;
      /** 主进程请求关闭窗口时回调渲染进程，返回取消订阅函数。 */
      onCloseRequest(handler: () => void): () => void;
      /** 渲染进程确认可以关闭。 */
      confirmClose(): Promise<void>;
    };
    project: {
      openDialog(): Promise<{ canceled: boolean; filePath: string | null }>;
      saveDialog(defaultName: string): Promise<{ canceled: boolean; filePath: string | null }>;
      readFile(filePath: string): Promise<Em3dFileReadResult>;
      writeFile(filePath: string, content: string): Promise<Em3dFileWriteResult>;
      listRecent(): Promise<Em3dRecentProject[]>;
      addRecent(entry: Em3dRecentProject): Promise<Em3dRecentProject[]>;
      clearRecent(): Promise<Em3dRecentProject[]>;
      writeAutosave(content: string, meta: Em3dAutosaveMeta): Promise<Em3dFileWriteResult>;
      readAutosave(): Promise<Em3dAutosaveReadResult>;
      clearAutosave(projectId: string): Promise<{ ok: boolean }>;
      confirmUnsavedChanges(projectName: string): Promise<Em3dUnsavedDecision>;
    };
    kernel: {
      /** 读取几何内核 wasm 二进制。 */
      readWasmBinary(): Promise<Em3dWasmReadResult>;
      /** 选择并读取 STEP 文件。 */
      importStep(): Promise<Em3dStepImportResult>;
      /** 保存 STEP 文件。 */
      exportStep(content: string, defaultName: string): Promise<Em3dStepExportResult>;
    };
    simulation: {
      /** 检测 gmsh 是否可用（可传入显式路径）。 */
      checkGmsh(explicitPath?: string): Promise<Em3dGmshCheckResult>;
      /** 生成网格：写入临时 STEP 并调用 gmsh CLI。 */
      generateMesh(request: Em3dMeshGenerationRequest): Promise<Em3dMeshGenerationResult>;
      /** 检测 CalculiX 是否可用（可传入显式路径）。 */
      checkCalculix(explicitPath?: string): Promise<Em3dCalculixCheckResult>;
      /** 真实运行 CalculiX。 */
      solve(request: Em3dSolveRequest): Promise<Em3dSolveResult>;
      /** 取消正在运行的求解任务。 */
      cancelSolve(jobId: string): Promise<boolean>;
      /** 导出分析结果（CSV / 报告）。 */
      exportResult(content: string, defaultName: string): Promise<Em3dResultExportResult>;
    };
  }

  interface Window {
    em3d?: Em3dBridge;
  }
}
