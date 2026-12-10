# Agent 约定

- 交付前检查本次 diff。用户可见流程或文案有变化时，核对双语 README 和应用内帮助并更新受影响的说明。产品范围、规则或验收有变化时，更新 [PRD](docs/PRD.md)。实现状态或后续计划变化时，核对 [审查记录](docs/REVIEW.md) 和 [路线图](docs/ROADMAP.md)。
- 在 [更新日志](CHANGELOG.md) 的当前待上传版本小节记录实际用户可见变更；不使用 Unreleased。一次远端上传中的代码、版本号和日志条目必须属于同一版本。依据 diff 编写语义内容，避免生成占位条目。内部重构和测试变化按实际影响判断。
- 版本变化时按 [发布维护说明](docs/RELEASING.md) 同步元数据。提交前查看 `git diff --cached` 并运行 `npm run docs:check`。已启用的 hook 自动校验暂存快照。部分暂存时单独检查待提交的文档片段。
