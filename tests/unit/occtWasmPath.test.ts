/**
 * 几何内核 wasm 路径解析回归测试。
 *
 * 这条路径一旦算错，打包后的应用会完全无法加载参数化 CAD 内核，
 * 而报错位置（渲染进程 wasm 实例化）与真正原因相距很远。
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildOcctWasmCandidates,
  MODULE_WASM_SEGMENTS,
  PACKAGED_WASM_SEGMENTS,
} from '../../electron/ipc/occtWasmPath';

const appPath = path.resolve(path.sep, 'opt', 'easymodel3d');
const moduleDir = path.join(appPath, 'dist', 'electron', 'ipc');

describe('几何内核 wasm 路径解析', () => {
  it('打包候选指向渲染进程构建产物中的 wasm', () => {
    const [packaged] = buildOcctWasmCandidates({ moduleDir, appPath });
    expect(packaged).toBe(path.join(appPath, 'dist', 'renderer', 'assets', 'opencascade.wasm'));
  });

  it('打包候选不会落到 dist/electron 内部', () => {
    const [packaged] = buildOcctWasmCandidates({ moduleDir, appPath });
    expect(packaged).not.toContain(path.join('dist', 'electron', 'renderer'));
  });

  it('候选列表按优先级覆盖构建产物与 node_modules 回退', () => {
    const candidates = buildOcctWasmCandidates({ moduleDir, appPath });
    expect(candidates).toHaveLength(3);
    expect(candidates[1]).toBe(path.join(appPath, ...MODULE_WASM_SEGMENTS));
    expect(candidates[2]).toBe(path.join(appPath, '..', ...MODULE_WASM_SEGMENTS));
  });

  it('与 vite 的 wasm 资源命名规则保持一致', () => {
    const viteConfig = fs.readFileSync(path.resolve('vite.config.ts'), 'utf8');
    expect(viteConfig).toContain("'assets/opencascade.wasm'");
    expect(
      path
        .join(...PACKAGED_WASM_SEGMENTS)
        .split(path.sep)
        .join('/'),
    ).toBe('../../renderer/assets/opencascade.wasm');
  });
});
