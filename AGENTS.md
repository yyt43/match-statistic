# Agent 约定

- 交付前检查本次 diff。用户可见流程或文案有变化时，核对双语 README 和应用内帮助并更新受影响的说明。产品范围、规则或验收有变化时，更新 [PRD](docs/PRD.md)。实现状态或后续计划变化时，核对 [审查记录](docs/REVIEW.md) 和 [路线图](docs/ROADMAP.md)。
- 在 [更新日志](CHANGELOG.md) 的当前待上传版本小节记录实际用户可见变更；不使用 Unreleased。一次远端上传中的代码、版本号和日志条目必须属于同一版本。依据 diff 编写语义内容，避免生成占位条目。内部重构和测试变化按实际影响判断。
- 提交、推送或合并 PR 时查阅 [发布维护说明](docs/RELEASING.md)；版本变化时按其中流程同步元数据。提交前查看 `git diff --cached` 并运行 `npm run docs:check`。已启用的 hook 自动校验暂存快照。部分暂存时单独检查待提交的文档片段。

# 智能体协作与操作约定

- 默认由主智能体独立完成任务。
- 普通开发、Bug 修复、文档维护不主动创建子智能体。
- 只有任务可以明确拆分为相互独立的工作时，才申请使用子智能体。
- 不同智能体不得重复读取和审查相同文件。
- 不得让多个智能体同时修改同一个文件。
- 开始任务前，优先读取项目 AGENTS.md 和当前状态文档。
- 不重复扫描已经分析且没有变化的文件。
- 完成阶段性任务后，简要更新交接文档。
- 未经用户许可，不执行提交、推送和部署。

# 中大型项目开发

- 优先保留项目架构、模块依赖和关键技术决策。
- 保留已经完成的功能、尚未完成的任务和当前阻塞问题。
- 每个开发阶段结束时，给出一段进度和下一阶段计划。
- 恢复中断任务时，先看 git diff 确认实际代码状态。
- 只推进验证过的结论：未测、未跑通的方案标明状态。
- 保留重要的错误信息、测试结果和修复方案。
- 已经分析过且没变化的文件不重复扫描。

## 领域导航

- 赛制与数据模型：`src/types/index.ts`、`src/utils/matchGraph.ts`、`src/utils/elimination.ts`。
- 导出与未完成状态展示：`src/utils/export/excelExport.ts`、`src/components/export/RankingImageView.tsx`、`src/components/export/BracketImageView.tsx`、`src/components/export/ExcelExportModal.tsx`。
- 规则/赛段入口与说明：`src/utils/advancement.ts`、`src/components/help/helpContent.tsx`、`docs/PRD.md`。
- 回归入口：`src/utils/export/excelExport.test.ts`、`src/utils/matchGraph.test.ts`、`scripts/bracket-smoke.mjs`、`scripts/visual-regression.mjs`。

压缩上下文时额外保留：已修改文件的完整路径；上面「中大型项目开发」要保留的内容；若摘要缺少关键细节，重新读对应源文件，不靠猜。
