# 发布维护

版本来源为 `package.json`。在干净的发布准备工作区，可用 `npm version <版本> --no-git-tag-version` 一起更新包和锁文件中的项目版本。运行 `npm run release:sync` 同步中英文 README 的版本行、发布徽章和链接，然后运行 `npm run release:check` 校验。更新日志按待上传的一组改动使用单一版本小节，不设置 `Unreleased`；当前工作集中在 `0.8.0`。若本次上传要升版本，应把本次上传的改动全部写入同一个新版本小节，避免同一批远端更新同时出现新版本小节和 `Unreleased`。版本条目由维护者根据实际改动编写，并填入发布日期。文档正文和产品约定的维护见 [Agent 约定](../AGENTS.md)。

## 提交前检查

每个克隆可运行 `npm run hooks:install` 启用共享的 pre-commit hook。Windows 使用 Git for Windows 和 PATH 上的 Node。遇到已经配置的 `core.hooksPath` 或已有 hooks，安装器保留配置并报告冲突。可在原 pre-commit 流程中串接 `node scripts/check-docs.mjs`，并传播其退出状态。

`npm run docs:check` 与 hook 读取实际 Git 索引，因此同一文件可部分暂存。检查只读，显式暂存需要提交的修正后即可重试。发布同步命令直接修改工作树中的双语 README 版本字段，部分暂存时用 `git add -p` 选中相应片段。检查覆盖版本行、发布徽章、锁文件项目版本和最新日志小节结构。源码改动会提示复核语义内容，是否需要改动以及内容准确性由维护者根据 diff 判断。

PR 和 main 的 CI 运行 `release:check` 与 `docs:check` 校验已提交版本；提交前 hook 读取 Git 索引。标签发布还会比对标签与包版本。

## PR 合并

按用户已有授权执行提交、推送和合并，完整发布授权可覆盖这些步骤，无需逐项重复确认。只读查看 PR 本身不代表合并授权；确实缺少对应授权时才请求确认。优先使用 GitHub CLI 或官方 API。先查找同一来源分支的现有 PR，存在时继续处理，避免重复创建。仓库保护规则要求通过 PR 合并到 main。

合并前读取 PR 当前 head SHA、仓库分支保护要求的 required checks 和 PR 合并状态。先确认 required checks 清单成功读取；权限不足、接口错误或清单不明确时停止合并并报告。检查尚未出现、排队中或运行中时等待，通过有超时的工具调用观察进度；工具等待超时后重新读取检查状态，仍在运行则继续等待。检查本身超时或取消时诊断原因，在已有授权内修复或重跑；只有无法继续时才报告具体阻碍。CLI 可用 `gh pr checks <编号> --required --watch` 等待检查；API 方式同时核对 check runs、commit statuses 和 PR 合并状态，不能仅凭列表非空或请求返回成功判断通过。

失败或取消的必需检查须先诊断。若需修复，必须将修复提交并推送到 PR 分支，然后针对新 head 等待检查重新完成；未推送或新检查未通过时保持 PR 打开。必需检查显示 `skipped` 或 `neutral` 时，以仓库保护规则和合并状态判断是否被接受；无法证明规则接受该状态时按未通过处理，不合并。只有已确认所有必需检查满足规则且 PR 可合并后，才继续。

通过后重读 head SHA 和合并状态；head 已变化就放弃旧检查结果，重新读取 required checks 并等待新 head。以最后核验的 head SHA 绑定合并（CLI 的 `--match-head-commit` 或 REST 请求的 `sha`）。若服务报告 SHA 不匹配或 head 更新，重新读取 PR、head、检查和合并状态，回到检查流程，避免盲目重试。合并响应丢失时先读取 PR 的 merged 状态再决定下一步。成功后核对 PR 的 merge commit 和远端 main；本地无未提交改动时再快进同步。

验收覆盖检查挂起、失败、全部通过和 head 更新，以及等待超时/取消、必需检查状态不明或 skipped/neutral、SHA 冲突。挂起时限时等待；失败时保持 PR 打开，修复须推送后重跑；状态不能确认时停止；head 或 SHA 变化后重新检查。演练使用隔离样本，不为验证流程创建或合并真实 PR。
