/**
 * 渲染进程 CSP 回归测试。
 *
 * 生产构建的 CSP 会收紧来源；收紧过头会连 WebAssembly 编译一起禁掉，
 * 导致参数化 CAD 几何内核在安装版中永远无法就绪。
 */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import viteConfig from '../../vite.config';

/** vite 插件的最小结构。 */
interface CspPlugin {
  name: string;
  transformIndexHtml?: (html: string, context?: unknown) => string | Promise<string>;
}

const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
const plugins = (viteConfig.plugins ?? []) as unknown as CspPlugin[];

describe('渲染进程 CSP', () => {
  it('允许 WebAssembly 编译', () => {
    expect(html).toContain("script-src 'self' 'wasm-unsafe-eval'");
  });

  it('没有放开更宽松的 unsafe-eval', () => {
    expect(html).not.toContain("'unsafe-eval'");
  });

  it('生产构建移除开发服务器地址', async () => {
    const plugin = plugins.find((item) => item.name === 'harden-csp-for-production');
    expect(plugin).toBeDefined();
    expect(plugin?.transformIndexHtml).toBeTypeOf('function');
    const transformed = await plugin?.transformIndexHtml?.(html);
    expect(transformed).toBeTypeOf('string');
    expect(transformed).not.toContain('localhost:5173');
    expect(transformed).toContain("script-src 'self' 'wasm-unsafe-eval'");
  });
});
