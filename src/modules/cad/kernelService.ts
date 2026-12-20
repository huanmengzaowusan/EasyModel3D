/**
 * 几何内核应用服务。
 *
 * 对界面只暴露「内核是否就绪」以及少量代理能力：
 * 真正的几何运算由各业务服务通过适配器完成。
 *
 * 内核采用懒加载：应用启动时不会加载 65 MB 的 wasm，
 * 首次使用 CAD 功能时才开始加载，状态栏会显示加载进度。
 */

import {
  GeometryKernelAdapter,
  OcctKernel,
  loadOcctModule,
  type KernelError,
  type KernelFactory,
  type KernelInfo,
  type KernelResult,
  type KernelStatus,
} from '../../engines/kernel';
import { createBrowserKernelBinarySource } from '../../engines/kernel/occt/bootstrap.browser';

/** 全局唯一的几何内核适配器。 */
export const geometryKernel = new GeometryKernelAdapter(async () => {
  const module = await loadOcctModule(createBrowserKernelBinarySource());
  return new OcctKernel(module);
});

/**
 * 替换全局适配器的内核工厂。
 *
 * 仅供单元测试注入内核替身使用，生产环境不会调用；
 * 替换后需要重新 ensureReady 才会生效。
 */
export function setKernelFactory(factory: KernelFactory): void {
  geometryKernel.setFactory(factory);
}

/** 内核状态监听器。 */
export type KernelStatusListener = (status: KernelStatus, error: KernelError | null) => void;

export const kernelService = {
  /** 确保内核就绪；重复调用共享同一次加载。 */
  ensureReady(): Promise<KernelResult<KernelInfo>> {
    return geometryKernel.ensureReady();
  },

  /** 当前内核状态。 */
  getStatus(): KernelStatus {
    return geometryKernel.getStatus();
  },

  /** 加载失败时的错误信息。 */
  getError(): KernelError | null {
    return geometryKernel.getError();
  },

  /** 内核信息（未就绪时为 null）。 */
  getInfo(): KernelInfo | null {
    return geometryKernel.getInfo();
  },

  /** 订阅内核状态变化，返回取消订阅函数。 */
  subscribe(listener: KernelStatusListener): () => void {
    return geometryKernel.subscribe(listener);
  },

  /** 释放内核资源。 */
  dispose(): void {
    geometryKernel.dispose();
  },
};
