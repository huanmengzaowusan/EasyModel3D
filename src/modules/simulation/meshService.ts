/**
 * 网格前处理应用服务（阶段 9）。
 *
 * 界面只通过本服务触发网格化：
 *   源对象 → STEP 文本（几何内核，不写盘） → Gmsh CLI（受控 IPC）
 *   → MSH 2.2 解析 → 质量摘要 → 网格对象写入工程
 *
 * 本服务不使用模拟网格：Gmsh 缺失、退出码异常、MSH 格式错误、
 * 翻转单元或空网格一律返回错误，不把伪造数据写入工程。
 */

import { computeObjectSignature } from '../../core/cad/signature';
import { getSimulationBridge } from '../../core/ipc/bridge';
import { computeMeshQuality } from '../../core/simulation/meshQuality';
import { groupTrianglesByEntity, parseMsh22 } from '../../core/simulation/mshParser';
import { createMeshSettings, type MeshData } from '../../core/simulation/types';
import {
  createId,
  isMeshObject,
  type MeshModelObject,
  type ModelObject,
} from '../../core/types/document';
import { useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import { geometryKernel, kernelService } from '../cad/kernelService';
import { shapeService } from '../cad/shapeService';

/** Gmsh 检测结果（与桥接层一致，便于界面直接显示）。 */
export type GmshStatus = Em3dGmshCheckResult;

/** 网格生成结果。 */
export interface GenerateMeshResult {
  ok: boolean;
  /** 失败归类（1.0.1 错误处理规范）：校验失败、内核失败或网格生成失败。 */
  errorCode?:
    | 'VALIDATION_ERROR'
    | 'MESH_GENERATION_FAILED'
    | 'KERNEL_NOT_READY'
    | 'KERNEL_OPERATION_FAILED';
  errors: string[];
  warnings: string[];
  meshObject?: MeshModelObject;
  log?: string;
}

/** 从 MSH 文本构建网格数据的输入。 */
export interface BuildMeshDataInput {
  sourceObjectId: string;
  sourceSignature: string;
  mshText: string;
  elementSize: number;
  gmshVersion?: string;
}

/** 生成选项。 */
export interface GenerateMeshOptions {
  /** 显式指定的 gmsh.exe 路径。 */
  gmshPath?: string;
  /** 重新生成已有网格对象时传入其 ID，保留对象 ID 与名称。 */
  replaceMeshObjectId?: string;
  /** 网格化超时（毫秒）。 */
  timeoutMs?: number;
}

/** 检测 Gmsh 安装状态。 */
export async function checkGmsh(explicitPath?: string): Promise<GmshStatus> {
  const bridge = getSimulationBridge();
  if (!bridge) {
    return {
      ok: false,
      available: false,
      error: '当前环境没有桌面桥接，无法检测 Gmsh（请在 Electron 桌面端运行）',
    };
  }
  return bridge.checkGmsh(explicitPath);
}

/**
 * 把 Gmsh 输出的 MSH 2.2 文本转换为可保存的网格数据（纯函数）。
 *
 * 可独立单测：不访问 IPC、内核或 Zustand。
 */
export function buildMeshDataFromMsh(
  input: BuildMeshDataInput,
): { ok: true; value: MeshData; warnings: string[] } | { ok: false; errors: string[] } {
  const parsed = parseMsh22(input.mshText);
  if (!parsed.ok) {
    return { ok: false, errors: parsed.errors };
  }
  if (parsed.value.tetCount === 0) {
    return { ok: false, errors: ['网格中没有四面体单元，无法建立有限元模型'] };
  }
  if (!Number.isFinite(input.elementSize) || input.elementSize <= 0) {
    return { ok: false, errors: [`单元尺寸必须大于 0（mm），当前为 ${String(input.elementSize)}`] };
  }

  const quality = computeMeshQuality(parsed.value.positions, parsed.value.tets);
  if (quality.negativeVolumeCount > 0) {
    return {
      ok: false,
      errors: [`网格包含 ${quality.negativeVolumeCount} 个翻转（负体积）单元，拒绝写入工程`],
    };
  }

  const grouped = groupTrianglesByEntity(parsed.value.triangles);
  const warnings: string[] = [];
  if (grouped.surfaceGroups.length === 0) {
    warnings.push('网格没有表面面组，之后无法施加边界条件或载荷');
  }
  if (parsed.value.skippedElements > 0) {
    warnings.push(
      `已跳过 ${parsed.value.skippedElements} 个非四面体/三角形单元` +
        `（类型 ${parsed.value.skippedElementTypes.join(', ')}）`,
    );
  }

  return {
    ok: true,
    value: {
      sourceObjectId: input.sourceObjectId,
      sourceSignature: input.sourceSignature,
      settings: createMeshSettings(input.elementSize),
      nodes: [...parsed.value.positions],
      nodeCount: parsed.value.nodeCount,
      tets: [...parsed.value.tets],
      tetCount: parsed.value.tetCount,
      surfaceTriangles: grouped.surfaceTriangles,
      surfaceTriangleCount: grouped.surfaceTriangleCount,
      surfaceGroups: grouped.surfaceGroups,
      quality,
      generator: input.gmshVersion ? `Gmsh ${input.gmshVersion}` : 'Gmsh',
    },
    warnings,
  };
}

/**
 * 为指定实体生成网格并写入工程。
 *
 * 源对象必须是可解析为 B-rep 的实体（基础几何体 / 特征 / 实体）。
 */
export async function generateMeshForObject(
  objectId: string,
  elementSize: number,
  options: GenerateMeshOptions = {},
): Promise<GenerateMeshResult> {
  const state = useDocumentStore.getState();
  const source = state.document.objects.find((item) => item.id === objectId);
  if (!source) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: [`对象不存在：${objectId}`],
      warnings: [],
    };
  }
  if (source.kind === 'mesh' || source.kind === 'sketch') {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: ['请选择实体对象（基础几何体、特征或布尔实体）生成网格'],
      warnings: [],
    };
  }
  if (!Number.isFinite(elementSize) || elementSize <= 0) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: ['单元尺寸必须大于 0（mm）'],
      warnings: [],
    };
  }

  const bridge = getSimulationBridge();
  if (!bridge) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: ['当前环境没有桌面桥接，无法生成网格（请在 Electron 桌面端运行）'],
      warnings: [],
    };
  }

  setStatus('正在准备几何内核…');
  const ready = await kernelService.ensureReady();
  if (!ready.ok) {
    return {
      ok: false,
      errorCode: 'KERNEL_NOT_READY',
      errors: [ready.error.message],
      warnings: [],
    };
  }
  const shape = shapeService.resolveShape(source, state.document.objects);
  if (!shape.ok) {
    return {
      ok: false,
      errorCode: shape.error.code === 'NOT_READY' ? 'KERNEL_NOT_READY' : 'KERNEL_OPERATION_FAILED',
      errors: [shape.error.message],
      warnings: [],
    };
  }
  const exported = geometryKernel.exportStep(shape.value);
  if (!exported.ok) {
    return {
      ok: false,
      errorCode:
        exported.error.code === 'NOT_READY' ? 'KERNEL_NOT_READY' : 'KERNEL_OPERATION_FAILED',
      errors: [exported.error.message],
      warnings: [],
    };
  }

  setStatus('正在调用 Gmsh 生成网格…');
  const response = await bridge.generateMesh({
    stepText: exported.value,
    elementSize,
    ...(options.gmshPath ? { gmshPath: options.gmshPath } : {}),
    ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
  });
  if (!response.ok || !response.mshText) {
    return {
      ok: false,
      errorCode: 'MESH_GENERATION_FAILED',
      errors: [response.error ?? 'Gmsh 没有返回网格文件'],
      warnings: [],
      log: response.log,
    };
  }

  const built = buildMeshDataFromMsh({
    sourceObjectId: source.id,
    sourceSignature: computeObjectSignature(source, state.document.objects),
    mshText: response.mshText,
    elementSize,
    ...(response.gmshVersion ? { gmshVersion: response.gmshVersion } : {}),
  });
  if (!built.ok) {
    return {
      ok: false,
      errorCode: 'MESH_GENERATION_FAILED',
      errors: built.errors,
      warnings: [],
      log: response.log,
    };
  }

  const current = useDocumentStore.getState();
  const replaceId = options.replaceMeshObjectId;
  const existing = replaceId
    ? current.document.objects.find((item) => item.id === replaceId)
    : undefined;
  if (replaceId && (!existing || !isMeshObject(existing))) {
    return {
      ok: false,
      errorCode: 'VALIDATION_ERROR',
      errors: [`要替换的网格对象不存在：${replaceId}`],
      warnings: built.warnings,
      log: response.log,
    };
  }

  const meshObject: MeshModelObject =
    existing && isMeshObject(existing)
      ? {
          ...existing,
          mesh: built.value,
          parameters: { elementSize },
        }
      : {
          id: createId('mesh'),
          name: `${source.name} 网格`,
          kind: 'mesh',
          transform: {
            position: [...source.transform.position] as [number, number, number],
            rotation: [...source.transform.rotation] as [number, number, number],
            scale: [...source.transform.scale] as [number, number, number],
          },
          materialId: null,
          visible: true,
          mesh: built.value,
          parameters: { elementSize },
        };

  if (existing) {
    current.replaceObjects(
      current.document.objects.map((item) => (item.id === existing.id ? meshObject : item)),
    );
  } else {
    current.addObject(meshObject);
  }

  return {
    ok: true,
    errors: [],
    warnings: built.warnings,
    meshObject,
    log: response.log,
  };
}

/** 列出可作为网格来源的实体对象（供界面下拉选择）。 */
export function listMeshSourceObjects(document: { objects: ModelObject[] }): ModelObject[] {
  return document.objects.filter((object) => object.kind !== 'mesh' && object.kind !== 'sketch');
}

/** 设置状态栏消息。 */
function setStatus(message: string): void {
  useUiStore.getState().setStatusMessage(message, 'idle');
}
