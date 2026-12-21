/**
 * 第三方依赖许可证报告生成器（阶段 12）。
 *
 * 用法：node scripts/generate-licenses.cjs
 * 输出：docs/third-party-licenses.md
 *
 * 说明：
 * - 只统计 package.json dependencies（运行时依赖），devDependencies 不随安装包分发；
 * - 递归遍历 node_modules 中每个包的 package.json，读取 license 字段；
 * - 对 GPL 系列许可证（opencascade.js）输出特别说明；
 * - 结果按包名排序，重复版本取去重合并。
 */

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const prodDeps = Object.keys(pkg.dependencies ?? {});

/** 递归收集目录下所有含 package.json 的包目录（跳过内部 node_modules 嵌套由 walk 自然覆盖）。 */
function walkPackages(dir, results, seen) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    if (entry.name.startsWith('@')) {
      // scoped 包目录
      walkPackages(path.join(dir, entry.name), results, seen);
      continue;
    }
    if (entry.name === 'node_modules') {
      walkPackages(path.join(dir, entry.name), results, seen);
      continue;
    }
    const pkgDir = path.join(dir, entry.name);
    const pkgJsonPath = path.join(pkgDir, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) {
      // 有些包目录下没有 package.json（异常情况），继续深入
      walkPackages(pkgDir, results, seen);
      continue;
    }
    const jsonPath = path.resolve(pkgJsonPath);
    if (seen.has(jsonPath)) continue;
    seen.add(jsonPath);
    let meta;
    try {
      meta = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    } catch {
      continue;
    }
    let license = meta.license ?? meta.licenses ?? 'UNKNOWN';
    if (Array.isArray(license)) {
      license = license.map((item) => (typeof item === 'string' ? item : item.type)).join(', ');
    } else if (typeof license === 'object' && license !== null) {
      license = license.type ?? JSON.stringify(license);
    }
    results.push({
      name: `${meta.name ?? entry.name}`,
      version: meta.version ?? 'unknown',
      license: String(license),
      homepage: meta.homepage ?? meta.repository ?? '',
    });
    // 递归嵌套依赖
    const nested = path.join(pkgDir, 'node_modules');
    if (fs.existsSync(nested)) walkPackages(nested, results, seen);
  }
}

/** 读取顶层生产依赖的完整依赖闭包（遍历 package.json dependencies）。 */
function collectClosure() {
  const results = [];
  const seen = new Set();
  walkPackages(path.join(root, 'node_modules'), results, seen);
  return results;
}

const all = collectClosure();
// 只保留顶层声明依赖可达的包：node_modules 扁平化下难以精确追踪，
// 因此报告分两节：① 顶层生产依赖；② 全部扫描到的包（含传递依赖），
// 均按名称+版本去重。
const topLevel = [];
const seenTop = new Set();
for (const dep of prodDeps) {
  const dir = path.join(root, 'node_modules', ...dep.split('/'));
  const pkgJsonPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) continue;
  const meta = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  let license = meta.license ?? 'UNKNOWN';
  if (Array.isArray(license))
    license = license.map((i) => (typeof i === 'string' ? i : i.type)).join(', ');
  else if (typeof license === 'object' && license !== null) license = license.type;
  topLevel.push({ name: meta.name ?? dep, version: meta.version, license: String(license) });
  seenTop.add(`${meta.name}@${meta.version}`);
}

const dedupe = (rows) => {
  const map = new Map();
  for (const row of rows) {
    const key = `${row.name}@${row.version}`;
    if (!map.has(key)) map.set(key, row);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
};

const transitive = dedupe(all).filter((row) => !seenTop.has(`${row.name}@${row.version}`));

const gplRisk = dedupe(all).filter((row) => /GPL/i.test(row.license));

const table = (rows) =>
  [
    '| 包名 | 版本 | 许可证 |',
    '| --- | --- | --- |',
    ...rows.map((r) => `| ${r.name} | ${r.version} | ${r.license} |`),
  ].join('\n');

const md = `# 第三方依赖许可证报告

> 由 \`scripts/generate-licenses.cjs\` 自动生成，生成时间：${new Date().toISOString().slice(0, 10)}。
> 只统计运行时依赖（dependencies）；开发依赖（devDependencies）不随安装包分发，不在本报告范围内。

## 1. 顶层生产依赖（${topLevel.length} 个）

${table(topLevel)}

## 2. 传递依赖（${transitive.length} 个）

${table(transitive)}

## 3. GPL 系列许可证特别说明

${gplRisk.length === 0 ? '未发现 GPL 系列许可证。' : table(gplRisk)}

### opencascade.js 许可说明

opencascade.js 的发布许可证为 **LGPL-2.1-only**（其内置 OpenCascade 几何内核
同为 LGPL-2.1-with-exception）。本项目将 opencascade.js 作为运行时依赖打包分发，
属于聚合使用，按 LGPL-2.1 要求：

- 分发时必须随附 opencascade.js 的 LGPL-2.1 许可证文本（见其包内 LICENSE 文件）；
- 必须提供其源码获取方式：https://github.com/donalffons/opencascade.js ；
- 必须允许用户重新链接或替换该库：安装包内置完整 node_modules/opencascade.js 目录，
  用户可直接替换该目录实现重新链接。

## 4. 求解器与网格工具（不捆绑、运行时外部调用）

以下 GPL 软件以**独立子进程**方式调用，不随安装包分发，不构成聚合分发：

- **CalculiX（ccx，GPL-2.0）**：用户自行安装，应用只生成输入文件并读取结果，见 ADR-0012；
- **Gmsh（GPL-2.0-or-later）**：用户自行安装，应用通过外部进程调用生成网格，见 ADR-0011。

由于不捆绑、不再分发，不触发 GPL 对本应用的传染条款。
`;

fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs', 'third-party-licenses.md'), md, 'utf8');
console.log(
  `已生成 docs/third-party-licenses.md：顶层 ${topLevel.length} 个，传递 ${transitive.length} 个，GPL 系 ${gplRisk.length} 个`,
);
