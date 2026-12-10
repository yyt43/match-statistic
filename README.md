# 诗意 · 比赛战绩统计系统

[English README](./README.en.md)

当前版本：v0.7.6

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![GitHub Pages](https://img.shields.io/badge/Deploy-GitHub%20Pages-blue)](https://yyt43.github.io/match-statistic/)
[![Release](https://img.shields.io/badge/Release-v0.7.6-orange)](https://github.com/yyt43/match-statistic/releases/tag/v0.7.6)

面向小型牌类、桌游和竞技赛事的浏览器工具，可分组、排对阵、录赛果、计算排名和导出成绩。支持瑞士轮、单败淘汰和 BO1 / BO3 / BO5 / BO7。

## 快速上手

1. [打开在线应用](https://yyt43.github.io/match-statistic/)。首页可继续当前赛事、新建赛事，或从「导入赛事数据」恢复之前导出的 JSON 存档。旧档缺少组内名次配对的落单处理设置时，导入会提示按「直接晋级下一赛段」处理。
2. 选择「单阶段赛事」，在工作区配置小组、赛制、轮次和局数。需要跨赛段晋级时，选择「多阶段赛事」，从空白、诗意杯 S3 或共鸣杯预设开始，设置各赛段的赛制、晋级去向和接收名单落位，再查看规则检查和流程图。按组内名次配对时，可设置落单选手轮空或直接晋级。
3. 在工作区的「开赛准备」里下载模板或导入选手信息表（XLSX、XLS、CSV）。Excel 可按工作表名匹配小组。检查昵称、选手编号、UID 和 QQ，必要时用「一键编号」补空缺。单败淘汰可在确认开赛前调整签位。
4. 开赛后逐轮录入比分，可使用「快速录分」或通过「导入赛果」上传赛果表。导入窗口提供模板。导入按选手编号匹配各组当前轮次，有冲突时在预览中核对。每轮录完可生成下一轮，最后一轮复核后点击「确认结束比赛」。多阶段赛事在相应赛段的全部小组结束后，计算、预览并确认晋级名单。
5. 将排行榜或对阵导出为 Excel 或 PNG。需要备份或换设备时，导出赛事 JSON，再从首页导入恢复。赛事保存在当前浏览器中，清除站点数据会删除本地存档。换赛事或清理浏览器前可先导出备份。

![赛事工作区桌面预览](./docs/screenshots/main-desktop.png)

打开应用内的「帮助与说明」可查看配对、排名、轮空、弃赛、加赛规则和键盘快捷键。正式比赛前可用测试模式模拟一次赛程，对照赛事规则核对配对和排名。

## 本地开发

使用 CI 同款 Node.js 22，在项目目录运行：

```bash
npm ci
npm run dev
```

浏览器打开 Vite 输出的地址。运行 `npm run build` 生成用于静态托管的 `dist/`。项目使用 [GitHub Pages 工作流](./.github/workflows/deploy.yml) 在 `main` 更新时部署。

## 详细文档

- 产品功能和验收标准见[产品需求文档](./docs/PRD.md)，版本变化见[更新日志](./CHANGELOG.md)，后续计划见[路线图](./docs/ROADMAP.md)。
- 开发和验证命令见[贡献指南](./CONTRIBUTING.md)，实现细节见[技术架构](./docs/ARCHITECTURE.md)。
- 数据存储与清理见[隐私说明](./PRIVACY.md)，许可见 [MIT 许可证](./LICENSE)和[第三方许可](./THIRD_PARTY_NOTICES.md)。
- 反馈可提交到 [GitHub Issues](https://github.com/yyt43/match-statistic/issues)，或联系开发者 ShiyiPai [2845850691@qq.com](mailto:2845850691@qq.com)。安全问题请参考[安全说明](./SECURITY.md)。
