/**
 * 几何内核适配器（计算引擎层对外唯一入口）。
 *
 * 设计约束（ADR-0003 / ADR-0010）：
 * - 界面组件与业务服务不得直接调用任何几何内核 API，只能经过本适配器；
 * - 内核不可用时必须返回可识别错误（`NOT_READY`），不得静默失败；
 * - 内核懒加载：应用启动不加载内核，首次使用内核功能时才加载。
 */

import {
  kernelFail,
  kernelOk,
  type GeometryKernel,
  type KernelAxis,
  type KernelBooleanOperation,
  type KernelError,
  type KernelInfo,
  type KernelMeasurements,
  type KernelMeshData,
  type KernelPrimitiveSpec,
  type KernelProfile,
  type KernelResult,
  type KernelShape,
  type KernelStatus,
} from './types';
import type { Transform3D, Vec3 } from '../../core/types/document';

/** 内核状态监听器。 */
export type KernelStatusListener = (status: KernelStatus, error: KernelError | null) => void;

/** 创建内核实例的工厂。 */
export type KernelFactory = () => Promise<GeometryKernel>;

export class GeometryKernelAdapter {
  private implementation: GeometryKernel | null = null;

  private currentStatus: KernelStatus = 'idle';

  private failure: KernelError | null = null;

  private pending: Promise<KernelResult<KernelInfo>> | null = null;

  private readonly listeners = new Set<KernelStatusListener>();

  constructor(private factory: KernelFactory) {}

  /**
   * 替换内核工厂。
   *
   * 仅供单元测试注入内核替身使用：生产环境的内核实现固定为 OpenCascade，
   * 界面与应用服务都不会调用本方法。
   */
  setFactory(factory: KernelFactory): void {
    this.factory = factory;
  }

  /** 当前内核状态。 */
  getStatus(): KernelStatus {
    return this.currentStatus;
  }

  /** 加载失败时的错误信息。 */
  getError(): KernelError | null {
    return this.failure;
  }

  /** 内核信息；未就绪时返回 null。 */
  getInfo(): KernelInfo | null {
    return this.implementation ? this.implementation.info : null;
  }

  /** 是否已就绪。 */
  isReady(): boolean {
    return this.currentStatus === 'ready' && this.implementation !== null;
  }

  /**
   * 订阅内核状态变化。
   *
   * 返回取消订阅函数。
   */
  subscribe(listener: KernelStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      listener(this.currentStatus, this.failure);
    }
  }

  private setStatus(status: KernelStatus, error: KernelError | null = null): void {
    this.currentStatus = status;
    this.failure = error;
    this.notify();
  }

  /**
   * 确保内核可用。
   *
   * 并发调用共享同一次加载；加载失败时后续调用会立即返回同样的错误，
   * 不会反复触发 65 MB 的 wasm 加载。
   */
  async ensureReady(): Promise<KernelResult<KernelInfo>> {
    if (this.implementation && this.currentStatus === 'ready') {
      return kernelOk(this.implementation.info);
    }
    if (this.currentStatus === 'failed' && this.failure) {
      return { ok: false, error: this.failure };
    }
    if (this.pending) {
      return this.pending;
    }

    this.setStatus('loading');
    this.pending = this.factory()
      .then((kernel) => {
        this.implementation = kernel;
        this.setStatus('ready');
        return kernelOk(kernel.info);
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        const kernelError = {
          code: 'NOT_READY' as const,
          message: `几何内核加载失败：${message}`,
          detail: '模型仍可在网格模式下显示，但精确体积、布尔运算与特征功能不可用。',
          name: 'GeometryKernelError',
        };
        this.setStatus('failed', kernelError);
        return { ok: false, error: kernelError } satisfies KernelResult<KernelInfo>;
      })
      .finally(() => {
        this.pending = null;
      });

    return this.pending;
  }

  /** 取出可用内核；不可用时返回 NOT_READY 错误。 */
  private require(): KernelResult<GeometryKernel> {
    if (!this.implementation || this.currentStatus !== 'ready') {
      return kernelFail(
        'NOT_READY',
        '几何内核尚未就绪，请先执行一次内核初始化',
        this.failure?.message,
      );
    }
    return kernelOk(this.implementation);
  }

  createPrimitive(spec: KernelPrimitiveSpec): KernelResult<KernelShape> {
    const kernel = this.require();
    return kernel.ok ? kernel.value.createPrimitive(spec) : kernel;
  }

  booleanOperation(
    operation: KernelBooleanOperation,
    first: KernelShape,
    second: KernelShape,
  ): KernelResult<KernelShape> {
    const kernel = this.require();
    return kernel.ok ? kernel.value.booleanOperation(operation, first, second) : kernel;
  }

  extrude(
    profile: KernelProfile,
    distance: number,
    direction: Vec3,
  ): KernelResult<KernelShape> {
    const kernel = this.require();
    return kernel.ok ? kernel.value.extrude(profile, distance, direction) : kernel;
  }

  revolve(profile: KernelProfile, axis: KernelAxis, angleDeg: number): KernelResult<KernelShape> {
    const kernel = this.require();
    return kernel.ok ? kernel.value.revolve(profile, axis, angleDeg) : kernel;
  }

  transform(shape: KernelShape, transform: Transform3D): KernelResult<KernelShape> {
    const kernel = this.require();
    return kernel.ok ? kernel.value.transform(shape, transform) : kernel;
  }

  measure(shape: KernelShape): KernelResult<KernelMeasurements> {
    const kernel = this.require();
    return kernel.ok ? kernel.value.measure(shape) : kernel;
  }

  tessellate(shape: KernelShape, deflection: number): KernelResult<KernelMeshData> {
    const kernel = this.require();
    return kernel.ok ? kernel.value.tessellate(shape, deflection) : kernel;
  }

  exportStep(shape: KernelShape): KernelResult<string> {
    const kernel = this.require();
    return kernel.ok ? kernel.value.exportStep(shape) : kernel;
  }

  importStep(text: string): KernelResult<KernelShape[]> {
    const kernel = this.require();
    return kernel.ok ? kernel.value.importStep(text) : kernel;
  }

  /** 释放内核资源（应用退出时调用）。 */
  dispose(): void {
    if (this.implementation) {
      this.implementation.dispose();
      this.implementation = null;
    }
    this.setStatus('idle');
  }
}
