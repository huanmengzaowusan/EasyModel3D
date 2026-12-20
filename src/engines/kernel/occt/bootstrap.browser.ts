/**
 * 渲染进程的内核二进制来源。
 *
 * 渲染进程没有 Node 权限，不能直接读盘：
 * wasm 字节由主进程读取后经受控 IPC 传入。
 * 浏览器预览模式（无 Electron 桥接）下退回到构建产物直读。
 */

import wasmUrl from 'opencascade.js/dist/opencascade.wasm.wasm?url';
import { getDesktopBridge } from '../../../core/ipc/bridge';
import type { KernelBinarySource } from './occtLoader';

/** 渲染进程构建产物中的 wasm 地址。 */
export const OCCT_WASM_URL = wasmUrl;

/** 创建渲染进程的内核二进制来源。 */
export function createBrowserKernelBinarySource(): KernelBinarySource {
  return {
    async load(): Promise<Uint8Array> {
      const bridge = getDesktopBridge();
      if (bridge?.kernel?.readWasmBinary) {
        const result = await bridge.kernel.readWasmBinary();
        if (!result.ok || !result.data) {
          throw new Error(result.error ?? '读取几何内核二进制失败');
        }
        return new Uint8Array(result.data);
      }

      const response = await fetch(new URL(wasmUrl, window.location.href).href);
      if (!response.ok) {
        throw new Error(`下载几何内核二进制失败：HTTP ${response.status}`);
      }
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}
