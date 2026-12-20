/**
 * OpenCascade 模块加载器。
 *
 * wasm 二进制由宿主环境提供：
 * - 桌面应用由主进程读盘后经受控 IPC 传给渲染进程（渲染进程没有 Node 权限）；
 * - 单元测试由 Node 直接读文件。
 *
 * 加载逻辑本身与运行环境无关，因此内核适配层可以在两种环境下复用。
 */

import type { OcctFactory, OcctModule } from './occtTypes';

/** 内核二进制来源。 */
export interface KernelBinarySource {
  /** 返回 wasm 二进制内容。 */
  load(): Promise<Uint8Array>;
}

/**
 * 加载 OpenCascade 模块。
 *
 * 内核胶水代码体积较大，采用动态导入：
 * 应用启动时不会下载与解析它，只有首次使用内核功能时才加载。
 */
export async function loadOcctModule(source: KernelBinarySource): Promise<OcctModule> {
  const [glue, binary] = await Promise.all([
    import('opencascade.js/dist/opencascade.wasm.js'),
    source.load(),
  ]);
  const factory = glue.default as unknown as OcctFactory;
  const module = await factory({
    wasmBinary: binary,
    // 内核的常规输出对用户没有意义，改为静默；错误输出保留到控制台。
    print: () => undefined,
    printErr: (...args: unknown[]) => {
      console.warn('[几何内核]', ...args);
    },
  });
  return module;
}
