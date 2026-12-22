/**
 * 几何内核 wasm 的路径解析。
 *
 * 这里只做纯路径计算，不触碰 Electron API，便于单元测试覆盖：
 * wasm 路径一旦算错，参数化 CAD 在打包后会整体不可用，且报错位置离现场很远。
 */

import path from 'node:path';

/** 打包产物中内核 wasm 的位置（相对主进程 ipc 模块目录）。 */
export const PACKAGED_WASM_SEGMENTS = [
  '..',
  '..',
  'renderer',
  'assets',
  'opencascade.wasm',
] as const;

/** node_modules 中内核 wasm 的相对位置（相对应用根目录）。 */
export const MODULE_WASM_SEGMENTS = [
  'node_modules',
  'opencascade.js',
  'dist',
  'opencascade.wasm.wasm',
] as const;

/** 路径解析所需的上下文。 */
export interface OcctWasmPathContext {
  /** 主进程 ipc 模块所在目录（编译产物中为 dist/electron/ipc）。 */
  moduleDir: string;
  /** 应用根目录（app.getAppPath()）。 */
  appPath: string;
}

/**
 * 构造 wasm 候选路径列表，按优先级排列。
 *
 * 1. 构建产物中的 wasm：打包后与开发构建都适用；
 * 2. 应用根目录下的 node_modules：主进程以应用方式启动时的回退；
 * 3. 应用根目录上一级下的 node_modules：以脚本方式启动主进程时的回退。
 */
export function buildOcctWasmCandidates(context: OcctWasmPathContext): string[] {
  const { moduleDir, appPath } = context;
  return [
    path.join(moduleDir, ...PACKAGED_WASM_SEGMENTS),
    path.join(appPath, ...MODULE_WASM_SEGMENTS),
    path.join(appPath, '..', ...MODULE_WASM_SEGMENTS),
  ];
}
