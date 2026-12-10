import { execFileSync } from 'node:child_process';
import { chmodSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const hook = fileURLToPath(new URL('../.githooks/pre-commit', import.meta.url));

function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
}

try {
  let configured;
  try {
    configured = git('config', '--get', 'core.hooksPath');
  } catch (error) {
    if (error.status !== 1) throw error;
  }

  if (configured !== undefined && configured !== '.githooks') {
    throw new Error('Git 已设置 core.hooksPath，请在现有 pre-commit 流程中接入 node scripts/check-docs.mjs。');
  }

  if (configured === undefined) {
    const hooksDirectory = git('rev-parse', '--path-format=absolute', '--git-path', 'hooks');
    let entries = [];
    try {
      entries = readdirSync(hooksDirectory, { withFileTypes: true });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (entries.some(entry => !entry.isDirectory() && !entry.name.endsWith('.sample'))) {
      throw new Error('默认 hooks 目录已有文件，请在现有 pre-commit 流程中接入 node scripts/check-docs.mjs。');
    }
  }

  if (process.platform !== 'win32') chmodSync(hook, 0o755);
  if (configured === undefined) git('config', '--local', 'core.hooksPath', '.githooks');
  console.log('项目 pre-commit hook 已启用。');
} catch (error) {
  console.error('无法启用项目 hook：' + error.message);
  process.exitCode = 1;
}
