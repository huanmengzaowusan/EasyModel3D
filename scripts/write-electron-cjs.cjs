/**
 * 根 package.json 使用 "type": "module"，而 Electron 主进程编译产物是 CommonJS。
 * 在 dist/electron 下写入一个 package.json，把该目录标记为 CommonJS 作用域。
 */
const fs = require('node:fs');
const path = require('node:path');

const targetDir = path.join(__dirname, '..', 'dist', 'electron');

if (!fs.existsSync(targetDir)) {
  fs.mkdirSync(targetDir, { recursive: true });
}

fs.writeFileSync(
  path.join(targetDir, 'package.json'),
  JSON.stringify({ type: 'commonjs' }, null, 2) + '\n',
  'utf8',
);
