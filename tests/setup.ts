import '@testing-library/jest-dom/vitest';

/**
 * jsdom 不实现 WebGL：把画布上下文固定为 null，
 * 让三维视口稳定进入「WebGL 不可用」分支，同时避免 jsdom 的 "Not implemented" 噪声日志。
 */
if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
}

/**
 * Three.js 在创建 WebGL 上下文失败时会固定输出一行错误日志。
 * 该日志在测试环境属预期行为，单独过滤以保持输出可读；其余错误一律照常输出。
 */
const originalConsoleError = console.error;
console.error = (...args: unknown[]) => {
  const first = args[0];
  if (typeof first === 'string' && first.includes('Error creating WebGL context')) {
    return;
  }
  originalConsoleError(...args);
};
