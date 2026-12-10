import { execFileSync } from 'node:child_process';
import { inspectReleaseMetadata, reportReleaseCheck } from './sync-release-metadata.mjs';

function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function readIndex(path) {
  try {
    return git('show', ':' + path);
  } catch (error) {
    throw new Error('无法从 Git 暂存快照读取 ' + path + '。请检查该文件是否已删除或存在未解决的冲突。', { cause: error });
  }
}

try {
  if (!reportReleaseCheck(inspectReleaseMetadata(readIndex))) {
    console.error('请修正元数据，再显式暂存需要提交的片段。');
    process.exitCode = 1;
  }

  const changed = git('diff', '--cached', '--name-only', '--no-renames', '-z', '--', 'src/');
  if (changed.split('\0').some(path => path && !/\.(?:test|spec)\.[^/]+$/.test(path))) {
    console.log('暂存区有应用源码变化。请按 AGENTS.md 核对受影响的说明和更新日志。');
  }
} catch (error) {
  console.error('提交前文档检查失败：' + error.message);
  process.exitCode = 1;
}
