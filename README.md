# 诗意 · 比赛战绩统计系统

[English README](./README.en.md)

当前版本：v0.8.0

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![GitHub Pages](https://img.shields.io/badge/Deploy-GitHub%20Pages-blue)](https://yyt43.github.io/match-statistic/)
[![Release](https://img.shields.io/badge/Release-v0.8.0-orange)](https://github.com/yyt43/match-statistic/releases/tag/v0.8.0)

面向小型牌类、桌游和竞技赛事的浏览器工具，可分组、排对阵、录赛果、计算排名和导出成绩。支持瑞士轮、单败淘汰、双败淘汰和自定义签表，以及 BO1 / BO3 / BO5 / BO7。

## 快速上手

1. [打开在线应用](https://yyt43.github.io/match-statistic/)。首页可继续当前赛事、新建赛事，或从「导入赛事数据」恢复之前导出的 JSON 存档。旧档缺少组内名次配对的落单处理设置时，导入会提示按「直接晋级下一赛段」处理。
2. 选择「单阶段赛事」，在工作区配置小组、赛制、轮次和局数。需要跨赛段晋级时，选择「多阶段赛事」，从空白、诗意杯 S3、诗意杯 S4 或共鸣杯预设开始，设置各赛段的赛制、晋级去向和接收名单落位，再查看规则检查和流程图。双败使用固定标准签表，胜者组和败者组可分别设置逐轮局数，并设置总决赛方式；自定义签表可从空白或双败模板开始，自由编辑场次来源、轮次、局制和名次。选手区只保留可编辑的选手档案；开赛前统一在签位窗口设置单败/双败/自定义签表的首轮签位，开赛后双败/自定义对阵沿用统一对阵卡片，并可切换分区签表总览。
3. 在工作区的「开赛准备」里下载模板或导入选手信息表（XLSX、XLS、CSV）。Excel 可按工作表名匹配小组。检查昵称、选手编号、UID 和 QQ，必要时用「一键编号」补空缺。单败淘汰可在确认开赛前调整签位。
4. 瑞士轮和单败淘汰逐轮录入比分，可使用「快速录分」或通过「导入赛果」上传赛果表（XLSX、XLS 或 CSV）。导入窗口提供模板。导入按选手编号匹配各组当前轮次，有冲突时在预览中核对。每轮录完可生成下一轮，当前赛段全部小组最后一轮复核后点击「确认结束比赛」。多阶段赛事再计算、预览并确认晋级名单。
5. 将排行榜或对阵导出为 Excel 或 PNG。需要备份或换设备时，导出赛事 JSON，再从首页导入恢复。赛事保存在当前浏览器中，清除站点数据会删除本地存档。换赛事或清理浏览器前可先导出备份。

![赛事工作区桌面预览](./docs/screenshots/main-desktop.png)

打开应用内的「帮助与说明」可查看配对、排名、轮空、弃赛、加赛规则和键盘快捷键。正式比赛前可用测试模式模拟一次赛程，对照赛事规则核对配对和排名。

## 诗意杯 S4

选择「多阶段赛事 → 诗意杯 S4」，导入两组各 32 人的名单。四轮瑞士轮后，核对每组两名直通者和其余三胜选手；如遇资格线争议，先由裁判处理，再确认晋级。

突围赛打两轮，2–0 选手与直通者进入胜者组，1–1 选手进入败者组。双方到位即可录分，例如 G5 可以先于 G1 进行。两组首轮 BO3，G9–G21 为 BO5，G22 为单场 BO7，无起始优势、不重置。牌组、禁用和游戏内双负由裁判处理，只录入大场最终比分。晋级预览中把选手添加到新去向会替换其原有去向；回退上游赛段会连同所有下游晋级记录一起清空。

运行 `npm run verify:s4` 检查类型、规范、全量单测、构建体积和浏览器操作。回放使用模拟选手，覆盖 166 场和中途恢复；浏览器测试需 Chrome 或 Edge，可用 `BROWSER_PATH` 指定。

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
