/**
 * 几何内核适配层出口。
 *
 * 上层只从这里获取能力，不直接依赖具体内核实现。
 */

export * from './types';
export { GeometryKernelAdapter } from './GeometryKernelAdapter';
export type { KernelFactory, KernelStatusListener } from './GeometryKernelAdapter';
export { loadOcctModule } from './occt/occtLoader';
export type { KernelBinarySource } from './occt/occtLoader';
export { OcctKernel } from './occt/occtAdapter';
export type { OcctModule } from './occt/occtTypes';
