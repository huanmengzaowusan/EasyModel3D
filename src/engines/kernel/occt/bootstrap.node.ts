/**
 * Node 环境下的内核二进制来源（仅供单元测试使用）。
 *
 * 单元测试直接在 Node 中运行，可以直接读取 node_modules 里的 wasm；
 * 桌面应用走渲染进程 bootstrap，由主进程经 IPC 提供字节。
 */

import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { KernelBinarySource } from './occtLoader';

const require = createRequire(import.meta.url);

/** 定位 opencascade.js 的 dist 目录。 */
export function resolveOcctDistDir(): string {
  const packageJson = require.resolve('opencascade.js/package.json');
  return path.join(path.dirname(packageJson), 'dist');
}

/** 读取 wasm 二进制。 */
export async function readOcctWasmBinary(): Promise<Uint8Array> {
  const file = path.join(resolveOcctDistDir(), 'opencascade.wasm.wasm');
  const buffer = await readFile(file);
  return new Uint8Array(buffer);
}

/** 创建 Node 环境下的内核二进制来源。 */
export function createNodeKernelBinarySource(): KernelBinarySource {
  return {
    load: readOcctWasmBinary,
  };
}
