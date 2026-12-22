/**
 * 打包产物校验脚本。
 *
 * 校验安装包内的 app.asar 是否满足几何内核的加载条件：
 *   - wasm 是否位于主进程实际查找的路径上；
 *   - 渲染进程的 CSP 是否允许 WebAssembly 编译。
 *
 * 这两项曾经同时失效，导致安装版中的参数化 CAD 完全不可用，
 * 因此在发布前作为固定检查项。
 *
 * 用法：node scripts/verify-package.cjs [打包输出目录]
 */
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const rootDir = path.join(__dirname, '..');
const outputDir = process.argv[2] || path.join(rootDir, 'release');
const asarPath = path.join(outputDir, 'win-unpacked', 'resources', 'app.asar');

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok, detail: detail ?? '' });
  console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  -- ' + detail : ''));
}

if (!fs.existsSync(asarPath)) {
  console.error('未找到打包产物：' + asarPath);
  console.error('请先执行 npm run dist');
  process.exit(1);
}

const asar = require(path.join(rootDir, 'node_modules', '@electron', 'asar'));
const entries = asar.listPackage(asarPath);
// asar 在 Windows 上用反斜杠列出条目，统一成正斜杠便于比较。
const normalized = entries.map((item) => item.split(path.sep).join('/'));
// 比较用正斜杠，取文件时必须用 asar 原始条目（Windows 上是反斜杠）。
const findEntry = (suffix) => {
  const index = normalized.findIndex((item) => item.endsWith(suffix));
  return index >= 0 ? entries[index] : null;
};
const readEntry = (suffix) => {
  // asar 的读取接口按本机分隔符解析路径，且不接受开头的前导分隔符。
  const entryPath = suffix.split('/').join(path.sep);
  return asar.extractFile(asarPath, entryPath).toString('utf8');
};

// ---- 1. 主进程查找的 wasm 路径必须真实存在 -------------------------------
const wasmEntry = findEntry('renderer/assets/opencascade.wasm');
check(
  'app.asar 内含渲染进程构建产物的 wasm',
  Boolean(wasmEntry),
  wasmEntry ? wasmEntry.split(path.sep).join('/') : '未找到 dist/renderer/assets/opencascade.wasm',
);

const compiledCad = readEntry('dist/electron/ipc/cad.js');
check('主进程改用统一的 wasm 路径解析', compiledCad.includes('buildOcctWasmCandidates'));

// 编译产物中的相对路径片段必须能把 dist/electron/ipc 指向 dist/renderer/assets。
const resolverSource = readEntry('dist/electron/ipc/occtWasmPath.js');
const parentSegments = resolverSource.split("'renderer'")[0].match(/'\.\.'/g) || [];
check(
  'wasm 相对路径包含两级上级目录',
  parentSegments.length >= 2,
  'segments=' + JSON.stringify(parentSegments),
);

// ---- 2. 渲染进程 CSP 必须允许 WebAssembly --------------------------------
const rendererHtml = readEntry('dist/renderer/index.html');
check('渲染进程 CSP 允许 wasm-unsafe-eval', rendererHtml.includes("'wasm-unsafe-eval'"));
check('渲染进程 CSP 未放开 unsafe-eval', !rendererHtml.includes("'unsafe-eval'"));

// ---- 3. 安装包产物 --------------------------------------------------------
const installers = fs
  .readdirSync(outputDir)
  .filter((name) => name.startsWith('EasyModel3D-Setup-') && name.endsWith('.exe'))
  .map((name) => path.join(outputDir, name));

if (installers.length === 0) {
  check('存在 NSIS 安装包', false, outputDir);
} else {
  for (const installer of installers) {
    const bytes = fs.readFileSync(installer);
    const hash = createHash('sha256').update(bytes).digest('hex').toUpperCase();
    const size = bytes.length;
    console.log('');
    console.log('安装包：' + path.basename(installer));
    console.log(
      '  大小：' + size.toLocaleString('en-US') + ' 字节（' + (size / 1048576).toFixed(2) + ' MB）',
    );
    console.log('  SHA-256：' + hash);
    check('安装包在 GitHub Release 资产限制内（< 2 GB）', size < 2 * 1024 * 1024 * 1024);
    check(
      '安装包超出 GitHub 仓库单文件上限（100 MB），只能走 Releases 分发',
      size > 100 * 1024 * 1024,
    );
  }
}

const failed = checks.filter((item) => !item.ok);
console.log('');
console.log(
  failed.length === 0
    ? '全部通过：' + checks.length + ' 项'
    : '失败 ' + failed.length + ' / ' + checks.length + ' 项',
);
process.exit(failed.length === 0 ? 0 : 1);
