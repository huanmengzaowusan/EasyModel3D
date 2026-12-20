import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * 渲染进程（React UI）构建配置。
 * Electron 主进程与 preload 由 tsconfig.electron.json 单独编译到 dist/electron。
 */
export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      // 发布加固：生产构建的 CSP 不应包含开发服务器地址（离线运行原则）。
      name: 'harden-csp-for-production',
      apply: 'build',
      transformIndexHtml(html) {
        return html.replace(
          /connect-src[^;"]*/,
          "connect-src 'self'",
        );
      },
    },
  ],
  server: {
    port: 5173,
    strictPort: true,
  },
  // OpenCascade 胶水代码体积大且自带 wasm 加载逻辑，交给 Vite 直接处理更稳定。
  optimizeDeps: {
    exclude: ['opencascade.js'],
  },
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
    sourcemap: true,
    rollupOptions: {
      output: {
        // 几何内核的 wasm 需要稳定文件名：主进程按固定路径读取它。
        assetFileNames: (asset) =>
          asset.names?.some((name) => name.endsWith('opencascade.wasm.wasm'))
            ? 'assets/opencascade.wasm'
            : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
