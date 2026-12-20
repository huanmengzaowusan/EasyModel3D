/**
 * 参数化 CAD 应用服务。
 *
 * 界面层（菜单、工具栏、属性面板、草图编辑器）只通过本服务
 * 创建与修改草图、特征、实体，所有文档修改都进入撤销历史。
 *
 * 几何运算一律经由几何内核适配器完成，
 * 服务本身不接触 OpenCascade 的任何 API。
 */

import { CreateObjectCommand, UpdateSketchCommand } from '../../core/history/commands';
import type { BooleanOperation, FeatureAxis, FeatureType } from '../../core/cad/types';
import { createEmptySketch, type SketchData } from '../../core/sketch/types';
import {
  createId,
  type FeatureModelObject,
  type ModelObject,
  type SketchModelObject,
  type SolidModelObject,
} from '../../core/types/document';
import { getKernelBridge } from '../../core/ipc/bridge';
import { historyService } from '../history/historyService';
import { useDocumentStore } from '../../stores/documentStore';
import { geometryKernel, kernelService } from './kernelService';
import { shapeService } from './shapeService';

/** CAD 操作结果。 */
export interface CadResult<T> {
  ok: boolean;
  /** 成功时的结果数据。 */
  value: T | null;
  /** 失败原因。 */
  errors: string[];
  /** 成功时的提示文案。 */
  message?: string;
}

function ok<T>(value: T, message?: string): CadResult<T> {
  return { ok: true, value, errors: [], message };
}

function fail<T>(errors: string[]): CadResult<T> {
  return { ok: false, value: null, errors };
}

/** 生成草图名称：草图、草图 2、草图 3 …… */
function nextSketchName(objects: ModelObject[]): string {
  const used = new Set(
    objects.filter((object) => object.kind === 'sketch').map((object) => object.name),
  );
  if (!used.has('草图')) {
    return '草图';
  }
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `草图 ${index}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `草图 ${createId('sketch')}`;
}

/** 生成实体名称：实体、实体 2、实体 3 …… */
function nextSolidName(objects: ModelObject[], base: string): string {
  const used = new Set(objects.map((object) => object.name));
  if (!used.has(base)) {
    return base;
  }
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base} ${index}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `${base} ${createId('solid')}`;
}

export const cadService = {
  /**
   * 创建一张空草图。
   *
   * 草图进入撤销历史：删除草图与撤销删除都可回退。
   */
  createSketch(name?: string): CadResult<SketchModelObject> {
    const state = useDocumentStore.getState();
    const object: SketchModelObject = {
      id: createId('sketch'),
      name: name ?? nextSketchName(state.document.objects),
      kind: 'sketch',
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
      sketch: createEmptySketch(),
      parameters: {},
    };
    const result = historyService.execute(new CreateObjectCommand(object));
    if (!result.ok) {
      return fail(result.errors);
    }
    return ok(object, `已创建草图：${object.name}`);
  },

  /**
   * 更新草图内容（几何与约束）。
   *
   * 整体替换草图数据并进入撤销历史，
   * 因此绘制过程中可以逐步撤销。
   */
  updateSketch(objectId: string, sketch: SketchData): CadResult<SketchModelObject> {
    const state = useDocumentStore.getState();
    const target = state.document.objects.find((object) => object.id === objectId);
    if (!target || target.kind !== 'sketch') {
      return fail([`草图不存在：${objectId}`]);
    }
    const result = historyService.execute(new UpdateSketchCommand(objectId, target.sketch, sketch));
    if (!result.ok) {
      return fail(result.errors);
    }
    return ok({ ...target, sketch }, '草图已更新');
  },

  /**
   * 由草图创建特征。
   *
   * 特征依赖草图：草图变化后特征会自动重新求值。
   */
  async createFeature(
    sketchId: string,
    type: FeatureType,
    options: { distance?: number; angle?: number; axis?: FeatureAxis } = {},
  ): Promise<CadResult<FeatureModelObject>> {
    const state = useDocumentStore.getState();
    const sketch = state.document.objects.find((object) => object.id === sketchId);
    if (!sketch || sketch.kind !== 'sketch') {
      return fail([`草图不存在：${sketchId}`]);
    }

    const ready = await kernelService.ensureReady();
    if (!ready.ok) {
      return fail([ready.error.message]);
    }

    const object: FeatureModelObject = {
      id: createId('feature'),
      name: nextSolidName(state.document.objects, type === 'extrude' ? '拉伸体' : '旋转体'),
      kind: 'feature',
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
      feature: {
        type,
        sketchId,
        ...(type === 'revolve' && options.axis ? { axis: options.axis } : {}),
      },
      parameters:
        type === 'extrude'
          ? { distance: options.distance ?? 20 }
          : { angle: options.angle ?? 360 },
    };

    const result = historyService.execute(new CreateObjectCommand(object));
    if (!result.ok) {
      return fail(result.errors);
    }

    // 立即求值一次：生成失败要明确告诉用户，而不是留下一个空对象。
    const objects = useDocumentStore.getState().document.objects;
    const evaluation = shapeService.resolveShape(object, objects);
    if (!evaluation.ok) {
      return fail([evaluation.error.message]);
    }

    return ok(object, `已创建${type === 'extrude' ? '拉伸' : '旋转'}特征：${object.name}`);
  },

  /**
   * 对两个对象执行布尔运算。
   *
   * 结果是世界坐标下的新实体，其运算来源记录在对象数据中，
   * 来源变化时结果会自动重新求值。
   */
  async booleanOperation(
    operation: BooleanOperation,
    firstObjectId: string,
    secondObjectId: string,
  ): Promise<CadResult<SolidModelObject>> {
    const state = useDocumentStore.getState();
    const first = state.document.objects.find((object) => object.id === firstObjectId);
    const second = state.document.objects.find((object) => object.id === secondObjectId);
    if (!first || !second) {
      return fail(['布尔运算需要两个有效对象']);
    }
    if (first.id === second.id) {
      return fail(['布尔运算的两个对象不能是同一个']);
    }

    const ready = await kernelService.ensureReady();
    if (!ready.ok) {
      return fail([ready.error.message]);
    }

    const object: SolidModelObject = {
      id: createId('solid'),
      name: nextSolidName(
        state.document.objects,
        operation === 'union' ? '并集' : operation === 'difference' ? '差集' : '交集',
      ),
      kind: 'solid',
      // 布尔结果在世界坐标下生成，因此对象变换保持单位变换。
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
      materialId: null,
      visible: true,
      solid: { type: 'boolean', operation, firstObjectId, secondObjectId },
      parameters: {},
    };

    const objects = [...state.document.objects, object];
    const evaluation = shapeService.resolveShape(object, objects);
    if (!evaluation.ok) {
      return fail([evaluation.error.message]);
    }

    const result = historyService.execute(new CreateObjectCommand(object));
    if (!result.ok) {
      return fail(result.errors);
    }

    return ok(object, `已生成布尔运算结果：${object.name}`);
  },

  /**
   * 导入 STEP 文件。
   *
   * 文件选择与读盘在主进程完成，渲染进程只拿到文本；
   * 文本随实体一起保存在工程里，保证工程自包含。
   */
  async importStep(): Promise<CadResult<SolidModelObject[]>> {
    const bridge = getKernelBridge();
    if (!bridge) {
      return fail(['当前环境不支持 STEP 导入（需要桌面应用）']);
    }
    const picked = await bridge.importStep();
    if (!picked.ok) {
      return fail([picked.error ?? 'STEP 文件读取失败']);
    }
    if (picked.canceled || !picked.content) {
      return { ok: false, value: null, errors: ['已取消导入'] };
    }

    const ready = await kernelService.ensureReady();
    if (!ready.ok) {
      return fail([ready.error.message]);
    }

    const imported = geometryKernel.importStep(picked.content);
    if (!imported.ok) {
      return fail([imported.error.message]);
    }

    const fileName = picked.fileName ?? 'STEP 导入';
    const objects: SolidModelObject[] = [];
    for (let index = 0; index < imported.value.length; index += 1) {
      // 每次创建后文档都会更新，因此名称按最新文档状态编号。
      const state = useDocumentStore.getState();
      const object: SolidModelObject = {
        id: createId('solid'),
        name: nextSolidName(state.document.objects, `导入实体 ${index + 1}`),
        kind: 'solid',
        transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
        materialId: null,
        visible: true,
        solid: {
          type: 'imported',
          step: picked.content ?? '',
          fileName,
          solidIndex: index,
        },
        parameters: {},
      };
      const result = historyService.execute(new CreateObjectCommand(object));
      if (!result.ok) {
        return fail(result.errors);
      }
      objects.push(object);
    }

    return ok(objects, `已导入 ${objects.length} 个 STEP 实体`);
  },

  /**
   * 导出对象为 STEP 文件。
   *
   * 内核生成 STEP 文本，主进程负责选择路径并写盘。
   */
  async exportStep(objectId: string): Promise<CadResult<string>> {
    const state = useDocumentStore.getState();
    const object = state.document.objects.find((item) => item.id === objectId);
    if (!object) {
      return fail([`对象不存在：${objectId}`]);
    }

    const ready = await kernelService.ensureReady();
    if (!ready.ok) {
      return fail([ready.error.message]);
    }

    const shape = shapeService.resolveShape(object, state.document.objects);
    if (!shape.ok) {
      return fail([shape.error.message]);
    }

    const exported = geometryKernel.exportStep(shape.value);
    if (!exported.ok) {
      return fail([exported.error.message]);
    }

    const bridge = getKernelBridge();
    if (!bridge) {
      return fail(['当前环境不支持 STEP 导出（需要桌面应用）']);
    }
    const saved = await bridge.exportStep(exported.value, `${object.name}.step`);
    if (!saved.ok) {
      return fail([saved.error ?? 'STEP 文件写入失败']);
    }
    if (saved.canceled) {
      return { ok: false, value: null, errors: ['已取消导出'] };
    }

    return ok(saved.filePath ?? '', `已导出 STEP 文件：${saved.filePath ?? ''}`);
  },

  /** 内核状态（供状态栏显示）。 */
  getKernelStatus() {
    return kernelService.getStatus();
  },
};
