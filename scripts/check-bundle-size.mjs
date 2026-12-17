import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const assetsDir = join(root, 'dist', 'assets');

if (!existsSync(assetsDir)) {
  throw new Error('dist/assets not found. Run npm run build first.');
}

const assets = readdirSync(assetsDir)
  .filter(file => /\.(?:js|css)$/.test(file))
  .map(file => {
    const contents = readFileSync(join(assetsDir, file));
    return {
      file,
      gzipBytes: gzipSync(contents).byteLength,
    };
  })
  .sort((a, b) => b.gzipBytes - a.gzipBytes);

const totalGzip = assets.reduce((sum, asset) => sum + asset.gzipBytes, 0);
const checks = [
  {
    name: 'total gzip',
    actual: totalGzip,
    // 0.6.0 基线实测 436 KB；多阶段赛事与诗意杯 S3（晋级引擎、赛段设置页、规则说明）
    // 增加约 28 KB；0.6.1 的规则编辑器、流程图与规则检查再增加约 14 KB（实测 478 KB），
    // 故将总量上限调到 490 KB。0.6.2 起生产构建不再注入开发用的组件定位属性，
    // 实测回落到 440 KB。0.6.3 后的评审修复批（多标签页写保护、JSON 备份导入、
    // 快捷键守卫与导出预览本地化）实测 457 KB，余量约 33 KB。
     // 0.8.0 导入语义校验、双败/自定义签表导出与随机/结束流程修复增加约 1.2 KB；上限同步到 494 KB，后续继续优先拆分或瘦身。
     limit: 494 * 1024,
  },
  {
    name: 'largest asset',
    actual: assets[0]?.gzipBytes ?? 0,
    limit: 180 * 1024,
  },
  {
    name: 'main application',
    actual: assets.find(asset => /^index-.*\.js$/.test(asset.file))?.gzipBytes ?? 0,
    limit: 98 * 1024,
  },
];

console.log('Bundle size report');
for (const asset of assets.slice(0, 12)) {
  console.log(`  ${(asset.gzipBytes / 1024).toFixed(1).padStart(7)} KB  ${asset.file}`);
}
console.log(`  ${(totalGzip / 1024).toFixed(1).padStart(7)} KB  total`);

const failures = checks.filter(check => check.actual > check.limit);
if (failures.length > 0) {
  for (const failure of failures) {
    console.error(
      `Bundle budget exceeded: ${failure.name} is `
      + `${(failure.actual / 1024).toFixed(1)} KB, limit is ${(failure.limit / 1024).toFixed(1)} KB.`
    );
  }
  process.exitCode = 1;
}
