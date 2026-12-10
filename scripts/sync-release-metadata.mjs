import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const readWorkingFile = path => readFileSync(resolve(root, path), 'utf8');
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const releaseBadge = /^(\[!\[Release\]\(https:\/\/img\.shields\.io\/badge\/Release-)v\d+\.\d+\.\d+(-orange\)\]\(https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/releases\/tag\/)v\d+\.\d+\.\d+(\)[ \t]*\r?)$/gm;
const readmeVersions = [
  ['README.md', /^(当前版本：)v\d+\.\d+\.\d+([ \t]*\r?)$/gm],
  ['README.en.md', /^(Current version: )v\d+\.\d+\.\d+([ \t]*\r?)$/gm],
];

export function inspectReleaseMetadata(read, expectedTag) {
  const { version } = JSON.parse(read('package.json'));
  if (typeof version !== 'string' || !versionPattern.test(version)) {
    throw new Error('package.json 的 version 必须使用 X.Y.Z 格式。');
  }

  const tag = 'v' + version;
  const errors = [];
  const updates = new Map();

  for (const [path, pattern] of readmeVersions) {
    const original = read(path);
    if ([...original.matchAll(pattern)].length !== 1 || [...original.matchAll(releaseBadge)].length !== 1) {
      errors.push(path + ' 必须各有一处现有格式的版本行和发布徽章链接。');
      continue;
    }

    const updated = original
      .replace(pattern, (_, prefix, suffix) => prefix + tag + suffix)
      .replace(releaseBadge, (_, prefix, link, suffix) => prefix + tag + link + tag + suffix);
    if (updated !== original) updates.set(path, updated);
  }

  const lock = JSON.parse(read('package-lock.json'));
  if (lock.version !== version || lock.packages?.['']?.version !== version) {
    errors.push('package-lock.json 的项目版本应为 ' + version + '。请用 npm version <版本> --no-git-tag-version 更新版本，或用 npm install --package-lock-only 同步已有改动。');
  }

  const sections = read('CHANGELOG.md').split(/^## /m).slice(1);
  const latestRelease = sections.find(section => /^\[\d+\.\d+\.\d+\]/.test(section));
  const [heading, ...body] = latestRelease?.split(/\r?\n/) ?? [];
  if (!heading?.startsWith('[' + version + '] - ') ||
      !/^\[\d+\.\d+\.\d+\] - \d{4}-\d{2}-\d{2}[ \t]*$/.test(heading) ||
      !body.some(line => /^-\s+\S/.test(line))) {
    errors.push('CHANGELOG.md 的最新发布小节应为 [' + version + ']，并包含日期和实际改动。');
  }

  if (expectedTag !== undefined && expectedTag !== tag) {
    errors.push('Git 标签 ' + expectedTag + ' 与 package.json 预期的 ' + tag + ' 不一致。');
  }

  return { tag, updates, errors };
}

export function reportReleaseCheck({ tag, updates, errors }) {
  for (const path of updates.keys()) {
    console.error(path + ' 的版本信息需要同步。请运行 npm run release:sync。');
  }
  for (const error of errors) console.error(error);
  if (updates.size || errors.length) return false;
  console.log('发布元数据已同步至 ' + tag + '。');
  return true;
}

function main() {
  const args = process.argv.slice(2);
  const check = args[0] === '--check';
  const expectedTag = args[1] === '--tag' ? args[2] : undefined;
  if (args.length && (!check || (args.length !== 1 && !(args.length === 3 && expectedTag)))) {
    throw new Error('用法为 release:sync 或 release:check [--tag <标签>]。');
  }

  const result = inspectReleaseMetadata(readWorkingFile, expectedTag);
  if (check) {
    if (!reportReleaseCheck(result)) process.exitCode = 1;
    return;
  }

  // Validate both README layouts before writing either file.
  if (result.errors.some(error => readmeVersions.some(([path]) => error.startsWith(path + ' ')))) {
    throw new Error(result.errors.join('\n'));
  }

  for (const [path, updated] of result.updates) {
    writeFileSync(resolve(root, path), updated);
    console.log('已同步 ' + path + ' 至 ' + result.tag + '。');
  }
  if (!result.updates.size) console.log('README 版本已同步至 ' + result.tag + '。');
  for (const error of result.errors) console.warn(error);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
