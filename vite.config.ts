import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * 渲染进程（React UI）构建配置。
 * Electron 主进程与 preload 由 tsconfig.electron.json 单独编译到 dist/electron。
 */
export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist/renderer',
    emptyOutDir: true,
    sourcemap: true,
  },
});
