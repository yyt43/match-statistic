# 发布维护

版本来源为 `package.json`。在干净的发布准备工作区，可用 `npm version <版本> --no-git-tag-version` 一起更新包和锁文件中的项目版本。运行 `npm run release:sync` 同步中英文 README 的版本行、发布徽章和链接，然后运行 `npm run release:check` 校验。更新日志按待上传的一组改动使用单一版本小节，不设置 `Unreleased`；当前工作集中在 `0.7.6`。若本次上传要升版本，应把本次上传的改动全部写入同一个新版本小节，避免同一批远端更新同时出现新版本小节和 `Unreleased`。版本条目由维护者根据实际改动编写，并填入发布日期。文档正文和产品约定的维护见 [Agent 约定](../AGENTS.md)。

## 提交前检查

每个克隆可运行 `npm run hooks:install` 启用共享的 pre-commit hook。Windows 使用 Git for Windows 和 PATH 上的 Node。遇到已经配置的 `core.hooksPath` 或已有 hooks，安装器保留配置并报告冲突。可在原 pre-commit 流程中串接 `node scripts/check-docs.mjs`，并传播其退出状态。

`npm run docs:check` 与 hook 读取实际 Git 索引，因此同一文件可部分暂存。检查只读，显式暂存需要提交的修正后即可重试。发布同步命令直接修改工作树中的双语 README 版本字段，部分暂存时用 `git add -p` 选中相应片段。检查覆盖版本行、发布徽章、锁文件项目版本和最新日志小节结构。源码改动会提示复核语义内容，是否需要改动以及内容准确性由维护者根据 diff 判断。

PR 和 main 的 CI 运行 `release:check` 与 `docs:check` 校验已提交版本；提交前 hook 读取 Git 索引。标签发布还会比对标签与包版本。
