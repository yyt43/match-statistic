# Poetic Tournament Results System

[中文 README](./README.md)

Current version: v0.8.0

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![GitHub Pages](https://img.shields.io/badge/Deploy-GitHub%20Pages-blue)](https://yyt43.github.io/match-statistic/)
[![Release](https://img.shields.io/badge/Release-v0.8.0-orange)](https://github.com/yyt43/match-statistic/releases/tag/v0.8.0)

A browser-based tool for small card-game, tabletop, and competitive events. Organize groups, generate pairings, record scores, calculate standings, and export results. Supports Swiss, single-elimination, double-elimination, and custom bracket graphs with BO1, BO3, BO5, or BO7 matches.

## Quick start

1. [Open the app](https://yyt43.github.io/match-statistic/). From the home page, continue the current event, create an event, or use **Import tournament data** to restore an exported JSON backup. If a legacy backup needs a default for unpaired players in rank-paired stages, the app tells you they will advance to the next stage.
2. Choose **Single-stage event** and set the groups, tournament format, rounds, and match lengths in the workspace. To advance players between stages, choose **Multi-stage event** and start from scratch or load the Poetry Cup S3, Poetry Cup S4, or Resonance Cup preset. Set each stage’s format, advancement destinations, and arrival arrangement, then review the rule check and event flow diagram. Double elimination uses a fixed standard bracket with separate per-round match lengths for the winners and losers brackets, plus grand-final rules. A custom bracket can start blank or from the double-elimination template, then freely edit match sources, rounds, match lengths, and placements. The players panel contains editable participant profiles only. Before starting, a shared slot window configures the first-round seeds for single elimination, double elimination, and custom brackets; after starting, double-elimination/custom matches use the same match cards and a lane-based bracket overview.
3. In the workspace’s **Start preparation** panel, download the roster template or import your roster (XLSX, XLS, or CSV). Excel worksheet names can match group names. Check nicknames, participant codes, UIDs, and QQ numbers, and use **Fill missing codes** if needed. For single elimination, adjust bracket slots before confirming the start.
4. For Swiss and single elimination, enter results round by round with **Quick score entry** or upload a results file (XLSX, XLS, or CSV) through **Import results**. The import dialog provides a template. The importer uses participant codes to match each group’s current round. Review any conflicts in the preview. After scoring a round, generate the next round. After checking the final round in every group of the current stage, click **Confirm finish**. In a multi-stage event, calculate, preview, and confirm advancement after the stage has finished.
5. Export standings or pairings as Excel or PNG. To back up an event or move it to another device, export its JSON file and restore it from the home page. Events are stored in the current browser. Clearing site data deletes the local save, so export a backup before replacing the current event or clearing site data.

![Desktop tournament workspace](./docs/screenshots/main-desktop.png)

Open **Help & instructions** in the app for pairing, ranking, bye, withdrawal, and tiebreak playoff rules, as well as keyboard shortcuts. Before running an official event, you can use test mode to simulate the schedule and check pairings and standings against your event rules.

## Poetry Cup S4

Choose **Multi-stage event → Poetry Cup S4** and import two groups of 32. After four Swiss rounds, check the two direct qualifiers per group and the remaining three-win players. Resolve any disputed cutoffs before confirming advancement.

In the two-round breakout, 2–0 players join the direct qualifiers in the upper bracket and 1–1 players enter the lower bracket. Record any ready match, even G5 before G1. Both opening rounds are BO3, G9–G21 are BO5, and G22 is one BO7 with no starting advantage or reset. Referees handle deck rules, bans, and in-game double losses; enter only the final match score. Adding a player to a new destination in the advancement preview replaces that player’s previous destination; reverting an upstream stage clears all downstream advancement records as well.

Run `npm run verify:s4` for type checks, lint, all tests, production build, size budgets and browser checks. The simulated 166-match replay includes backup recovery. Set `BROWSER_PATH` if Chrome or Edge is not detected.

## Local development

Use Node.js 22, as in CI, and run the following from the project directory.

```bash
npm ci
npm run dev
```

Open the URL printed by Vite. Run `npm run build` to generate `dist/` for static hosting. The project uses a [GitHub Pages workflow](./.github/workflows/deploy.yml) to deploy updates to `main`.

## Further reading

- See the [product requirements](./docs/PRD.md) for features and acceptance criteria, the [changelog](./CHANGELOG.md) for releases, and the [roadmap](./docs/ROADMAP.md) for planned work.
- See the [contribution guide](./CONTRIBUTING.md) for development checks and the [technical architecture](./docs/ARCHITECTURE.md) for implementation details.
- See the [privacy notice](./PRIVACY.md) for data storage and removal, the [MIT license](./LICENSE), and the [third-party notices](./THIRD_PARTY_NOTICES.md).
- For feedback, use [GitHub Issues](https://github.com/yyt43/match-statistic/issues) or email ShiyiPai at [2845850691@qq.com](mailto:2845850691@qq.com). For security reports, see the [security policy](./SECURITY.md).
