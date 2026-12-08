# Poetic Tournament Results System

[中文 README](./README.md)

Current version: v0.7.5

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![GitHub Pages](https://img.shields.io/badge/Deploy-GitHub%20Pages-blue)](https://yyt43.github.io/match-statistic/)
[![Release](https://img.shields.io/badge/Release-v0.7.5-orange)](https://github.com/yyt43/match-statistic/releases/tag/v0.7.5)

![Project preview](./docs/social-preview.png)

A lightweight tournament management and result tracking tool for small card-game and competitive events. It helps with registration, grouping, round planning, match tracking, and leaderboard maintenance. It supports multiple groups, Swiss / single-elimination formats, BO1 / BO3 / BO5 / BO7 settings, and Excel / image / JSON exports.

This project is suited for tournament management, club events, team activities, and card-game competitions. Built with modern React + TypeScript, it can be directly deployed to GitHub Pages and is easy to customize or extend.

## Interface Preview

![Desktop interface](./docs/screenshots/main-desktop.png)

<p align="center">
  <img src="./docs/screenshots/main-mobile.png" width="320" alt="Mobile interface" />
</p>

## Key Highlights

- Multi-group tournament management: manage multiple groups, formats, and rounds in one event
- Event entry: the home page presents the saved event, single-stage and multi-stage setup options, and JSON import in distinct sections, using the same visual style as the workspace
- Multi-stage events: configure stages and formats first, then work in the same workspace, with one advancement confirmation per stage. Start from a blank setup or load the Poetry Cup S3 or Resonance Cup preset. Desktop layouts place stage editing beside rule checks and the event flow diagram, while narrow screens stack these sections vertically
- General advancement model: each stage declares "who advances where" (selection conditions + target stage) and "how arrivals line up" (order + same-group handling); stage rounds are derived by default, and both Swiss and single-elimination rounds can be set by hand (elimination rounds are capped by the theoretical depth)
- Poetry Cup S3 preset: group stage (groups A-D, 32 players each, 5 Swiss rounds of BO3), breakout stage (4-1 players from ranks 3-6, paired 3 vs 6 and 4 vs 5), playoffs (fixed 16-player seeds); every field stays editable after loading
- Resonance Cup preset: four 32-player groups play five BO3 Swiss rounds, the top four from each group advance to 16-player playoffs, and playoff series are BO3 / BO5 / BO5 / BO7; every field stays editable after loading
- Advancement engine: calculate, preview, confirm; revertible, and upstream results lock once the downstream stage has started
- Shared format draft: apply one configuration to the current group or all groups, with a pre-start event summary
- Dedicated pre-start workspace: hide rankings and match tables; switch between Format, Players, and Prepare from the mobile bottom navigation. The Prepare panel is titled Start preparation and appears alongside the other setup columns on desktop.
- Swiss / single-elimination support: elimination brackets follow roster order by default, can be adjusted before play, then lock into a fixed advancement path
- One-click Excel import: import player lists from plain text, CSV, TXT, and XLSX
- Multi-sheet workbook support: automatically identify sheet names as group names and import by group
- Unified player profiles: nickname, participant code, 9-digit UID, and QQ use one import template and one editable list
- Player edit protection: manual nickname changes remain in their original group after switching away and back
- Current group switcher: click Group A, B, C, or D directly in the Current Group bar
- Result workbook import: match by participant code, verify code plus UID, detect conflicts, and route exceptions to referees
- Tencent Docs compatibility: long headers, multiple sheets, screenshot filename references, and optional screenshot verification
- Bye / pre-drop / post-drop handling: supports common edge cases in competitive events
- Persistent operation history: the latest 30 tournament changes survive refresh and can be undone, redone, or restored
- Single-writer protection: the first tab edits while other tabs become read-only
- Configurable tiebreak chains: BO1 / multi-game presets plus custom metric ordering
- Consistent exports: rankings, image rankings, match tables, and summaries include participant code and UID
- Mobile navigation: use Format, Players, and Prepare before starting, then Matches, Ranking, Manage, and Export during a tournament; the workspace respects safe areas and preserves drafts when switching sections
- Adaptive player preview: automatically uses 1-4 columns by group count, including a stable 2x2 layout for four groups
- Start validation: block starting while roster codes, UIDs, QQ values, or nicknames still have errors
- Quick score entry: multi-group scoring with search, filters, detailed keyboard scores, and recorded-score display
- Safe undo: preserve pairings when results exist, or return an empty round to the previous round or setup
- Storage health: inspect primary/backup records, mirrors, snapshots, audit data, and repair storage
- Results export: Excel, image, and JSON export for reporting and backups
- Public hosting: ready for GitHub Pages and similar static deployments

## Project Overview

### Source structure

- `src/components/common`: shared dialogs, header, error boundary, and storage notices
- `src/components/competition`: tournament controls, groups, rounds, and playoffs
- `src/components/players`: player management, preview, drops, and rankings
- `src/components/matches`: match lists, result entry, and round editing
- `src/components/export`: Excel/image export and export previews
- `src/i18n`: translations, language context, and localization tests
- `src/store/actions`: competition lifecycle and snapshot actions
- `src/utils/storage`: IndexedDB, localStorage, snapshots, cross-tab sync, and writer locking
- `src/utils/export`: Excel, image, and JSON export
- `src/utils/import`: player profile, result workbook, and field auto-detection
- `src/utils/schema.ts`: import and persistence data validation

### Open and reusable

This project is licensed under the MIT License, which makes it suitable for public display, custom development, and lightweight tool reuse. The license is simple and permissive: you may use, modify, and distribute the software while keeping copyright notices intact.

- License file: [LICENSE](LICENSE)
- Privacy notice: [PRIVACY.md](PRIVACY.md)
- Third-party notices: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- Typical use cases: personal projects, team collaboration, tool-style open source projects
- Goal: easier learning, reuse, and extension while keeping a clear copyright record

- Project name: Poetic Tournament Results System
- Suitable for: card-game events, tabletop league tournaments, group competitions, internal match events
- Goal: reduce manual recordkeeping, unify tournament rules, and present standings clearly
- Stack: React 18 + TypeScript + Vite + Zustand + xlsx
- Deployment model: static frontend deployable to GitHub Pages, Vercel, Nginx, and similar platforms

## Open Source and Collaboration

- License: MIT License
- Default branch: main
- Recommended collaboration flow: feature branch -> PR -> review -> merge into main
- Bug and feature tracking: use GitHub Issues
- Contribution guide: see [CONTRIBUTING.md](CONTRIBUTING.md)

If you want to contribute, feel free to submit feature ideas, bug reports, or improvements.

## Contributing

We welcome contributions and improvements. Before opening a PR, please check the following:

- Confirm the need or reproduction in Issues to avoid duplicate work
- Use `main` as the stable baseline; create `feature/*` or `fix/*` branches for new work
- Follow the existing code structure and testing conventions; add regression tests when needed
- Before submitting, run: `npm run check`, `npm run test:coverage`, `npm run smoke`, `npm run visual:check`, and `npm run build`
- If the change affects Excel import, tournament rules, or ranking logic, update docs and tests together

For most changes, a concise and verifiable commit message is preferred.

## Branch Strategy

A simple branch model is recommended:

- main: stable release branch; ensure tests and build pass before publishing
- develop: optional integration branch for active development
- feature/*: feature branches for new work
- fix/*: bug fix branches
- hotfix/*: urgent production fixes

For small projects, `main` + `feature/*` is also perfectly acceptable.

Excel imports support text pasting, single-sheet imports, and multi-sheet workbook imports. When a workbook contains multiple sheets, the app automatically treats each sheet name as a group name and imports player names separately by sheet.

## Contents

- [Product Requirements (PRD)](docs/PRD.md)

- [Technical Architecture](docs/ARCHITECTURE.md)

- [Roadmap](docs/ROADMAP.md)

- [Features](#features)
- [Unified player workbook import](#unified-player-workbook-import)
- [Multi-sheet Excel import](#multi-sheet-excel-import)
- [Player profiles and UID](#player-profiles-and-uid)
- [Result workbook import](#result-workbook-import)
- [Quick score and undo rules](#quick-score-and-undo-rules)
- [Quick start](#quick-start)
- [Deploy to GitHub Pages](#deploy-to-github-pages)
- [Pairing rules](#pairing-rules)
- [Ranking rules](#ranking-rules)
- [Related links](#related-links)

## Features

### Tournament format and match length

- Match formats: Swiss + single elimination
- Match lengths: BO1 / BO3 / BO5 / BO7
- Playoff generation: when multiple players share equal tiebreak values, a playoff can be generated automatically

### Group and player management

- Multi-group tournament support: create multiple groups inside one event (1–20 groups)
- Overview of all players: preview all group rosters before the event starts and detect duplicate names or empty groups
- Player management: one unified workbook import for nickname, participant code, UID, and QQ, followed by direct editing in the same list

### Multi-stage events and built-in presets

- Event type: pick single-stage or multi-stage on the home page. Single-stage keeps the previous workspace and flow untouched. The setup page includes Poetry Cup S3 and Resonance Cup as built-in presets. Choose one from the "Start from" control to load its stages and rules, then edit anything you like.
- Stages and formats: define stage order and configure format (Swiss / single elimination), groups, players per group, per-round match length, and roster source. Rounds are derived by default (Swiss by the log2 of the group size, elimination by the worst-case headcount). Both formats accept a hand-set round count: Swiss allows up to players - 1 (capped at 20), and single elimination allows up to its theoretical depth (for example 16 players means at most 4 rounds, and you can set 1 round for a 16-into-8 play-in). Clearing the field returns to the derived value. The built-in presets fill these values for you, so the referee only imports rosters.
- Advancement destinations: each destination pairs selection conditions with a target stage. Conditions cover rank ranges, win ranges (elimination rounds for brackets, match wins for Swiss), and "best N across groups" (for example the best four 3rd places); one stage can point to several destinations, and conditions are evaluated inside every source group.
- Arrival arrangement: configured on the receiving stage under "Arrival arrangement", in two questions — first the order (in order / seeded spread / pinned slots), then the same-group handling (no special rule / avoid round 1 / pair by rank). The source stage only shows a summary such as "Arrangement: seeded spread · avoid round 1" with a jump link to the target stage.
- Rule editor: the setup page is split into stage settings, stage relationships, in-stage rules, advancement destinations, and arrival arrangement. Format is a segmented control, groups and headcount sit side by side, per-round match length lives in a collapsible section, and a stage can take several upstream sources (for example the playoffs receiving group qualifiers plus breakout winners).
- Rule check: before starting, the setup page reviews stage structure, roster sources, advancement conditions, win ranges against the stage round count, pinned slots, and rank pairings. Blocking issues disable the start button; warnings are informational only.
- Event flow diagram: arrows follow where players actually advance (the group stage pointing at both the breakout stage and the playoffs, for example), shown on the setup page and in the workspace rules summary.
- Format tab: for these two types the tab becomes a read-only rules summary covering every stage, with the full S3 rule text.
- Advancement: calculate, review the preview, then confirm to write rosters and fixed seeds into downstream stages. Reverting clears the downstream rosters, matches, and bracket and removes the record.
- Safeguards: downstream stages cannot start before the upstream advancement is confirmed; upstream results lock once the downstream stage has started.
- Exports: Excel sheet names carry the stage prefix (for example `小组赛 · A组-排行榜`) and include `最终名次` and `晋级记录` sheets; the image export offers a final-standings view; imported JSON is matched to the right event type automatically.

## Unified Player Workbook Import

Player management now has one unified workbook import:

1. Upload `.xlsx`, `.xls`, or `.csv`.
2. The app detects nickname, participant code, UID, and QQ columns.
3. Registration, summary, and aggregate sheets such as `报名信息`, `汇总`, `总表`, and `All` are skipped before sheet names are matched to groups.
4. Column mapping can be adjusted before importing when headers are ambiguous.

If you are unsure how to lay out the sheet, click **Download import template**: it produces a workbook with a `选手名单` sheet (columns: nickname / participant code / UID / QQ / group, with three sample rows) plus a `填写说明` field guide.

The previous name-only import, text-paste panel, and second import button have been removed.

The import process automatically removes blank rows, duplicate names, header-like labels, and irrelevant numeric / note columns to avoid empty names and duplicate entries.

## Multi-sheet Excel Import

When an Excel file contains multiple worksheets, the app maps group sheets by name:

- `Group A`, `Group B`, `Group C` become three separate groups
- Registration, summary, and aggregate sheets such as `报名信息`, `汇总`, `总表`, and `All` are skipped
- When a summary sheet and group sheets contain the same UID, the group sheets take priority
- Valid names inside each sheet are collected and deduplicated
- Empty sheets or sheets without valid names are skipped
- A single-sheet workbook follows the standard single-group flow

This is useful when organizers keep different group rosters in separate tabs and upload them together. If group sheets do not contain participant codes, use the one-click code action after import to fill them by group.

## Player Profiles and UID

Player management uses one unified player workbook. There is no separate Generic or Poetry Cup profile selector. Nickname, participant code, UID, and QQ are imported and edited in the same list.

Group switching is integrated into the Current Group bar. Click Group A, B, C, or D directly to switch.

The player workbook import is placed in the Event Data column on the pre-start workspace. Player rows are sorted strictly by participant code. Codes use the `A01-Z99` format with up to 99 numbers per group. If codes are missing, the one-click action fills only empty codes and never overwrites existing ones.

Nickname, participant code, UID, and QQ can be edited directly in the player list. The edit is written back to the player's original group, so it remains intact after switching to another group and back.

The profile importer automatically recognizes columns such as:

```text
Nickname / Player / Name / 游戏昵称 / 昵称
Participant code / 选手编号 / 参赛编号
UID / Game UID / 游戏UID / 玩家UID
QQ / QQ number / QQ号
```

Participant codes are preferably imported from the workbook. The one-click action can fill empty codes by group, but never overwrites existing values. Empty UID or QQ values do not block imports; when provided, they are validated for format and uniqueness. Once locked, participant codes and UIDs cannot be changed.

The app no longer requires a per-match confirmation or dispute flow. If a result is wrong, the referee edits or overrides it directly; imported results require a reason and preserve the override history.

## Result Workbook Import

The result importer accepts Tencent Docs exports and detects headers such as:

```text
Participant code: 我的选手编号 / 选手编号 / 参赛编号 / 编号
UID: 你的原神UID / 游戏UID / 玩家UID / UID
Result: 比赛结果 / 胜方比分 / 你获胜的比分是
Screenshot: 结算截图 / 小王子对局截图 / 截图 / 证据引用
```

No phase, group, or round selection is required. Results are matched across all groups by participant code and automatically use each group's current round, so one workbook can contain results for multiple groups.

If you would rather not build the header row by hand, click **Download template** in the import dialog: it writes a legal score for the current round's format (`我以 2-1 获胜` for BO3, `我以 3-2 获胜` for BO5) and includes a field-guide sheet.

Example:

| Participant code | Game UID | Result | Screenshot |
| --- | --- | --- | --- |
| A05 | 810000001 | 我以 2-1 获胜 | A-R1-03_01.jpg |

The importer supports multiple sheets, flexible column order, descriptive long headers, winner-perspective results, optional screenshots, conflict detection, and code-plus-UID identity verification. Code and UID mismatches are held for referee review.

## Quick Score and Undo Rules

### Keyboard scores

- `1` / `2`: record a straight-set win for the left or right player, such as `2-0` in BO3.
- `3+`: use the number shown on a detailed result button to record scores such as `2-1` or `3-1`.
- `D`: record a double-loss.
- `N`: jump to the next pending match.
- `←` / `→`: switch to the previous or next match.

The quick-score list and selected-match header display the recorded left-right score, such as `Left win 2-1` or `Recorded 1-2`.

### Undo results

- If the current round has entered results, roll back player stats, game records, dropout flags, and evidence; normal matches return to pending while the pairings remain for re-entry.
- If a later round has no entered result, remove its empty pairings and return to the previous round while keeping the previous round results.
- If round one has no entered result, remove the first-round pairings and return to setup.
- Automatic byes remain when only clearing results; they are removed when the corresponding round is returned or reset.

### Pairing and ranking

- Pairing algorithm: score bucket -> fold pairing -> exhaustive backtracking -> priority-based group shifting -> remaining byes
- Ranking rules: use the default format preset or configure a custom tiebreak chain
  - BO1: wins -> SOS -> SOSOS
  - BO3 / BO5 / BO7: wins -> SOS -> player game win rate -> opponent game win rate
- Double losses: supported in Swiss and regular pairings and recorded as `0-0`; both players receive a loss, while the score adds no played games to player or opponent game-rate denominators. Legacy `2-2` and similar scores are migrated to `0-0` on load and rankings are recalculated. A fixed elimination bracket forbids double-loss results and every match must produce an advancing winner

### Fixed elimination brackets

- **Default seeding**: generated from current roster order. With eight players: 1 vs 2, 3 vs 4, 5 vs 6, and 7 vs 8; adjacent winners meet in the next round.
- **Pre-start editing**: reset to roster order, redraw, swap slots, or assign a player/bye. Byes go to the earliest roster positions and never face each other. Brackets written by multi-stage advancement can also be edited before the stage is confirmed.
- **Self-pairing guard**: one participant identity (same id, participant code, UID, or nickname plus QQ) can only occupy one slot. Duplicate slots or duplicate winners become byes instead of a player facing themselves.
- **Locked confirmation**: confirmation locks both the bracket and roster. Later rounds only receive winners at fixed nodes and are never randomly repaired.
- **Round progression**: each completed round advances to the next fixed round. Future rounds are viewable but cannot be scored early; changing an earlier result is blocked after downstream results exist.
- **Withdrawals and undo**: a withdrawn player keeps the original slot and name and is treated as a forfeit. Returning to setup unlocks bracket editing.
- **Exports**: the bracket view supports PNG and Excel export with names, participant codes/UIDs, scores, winners, byes, and forfeits.

### Drop handling

- Pre-drop: a match-level withdrawal; the winner receives the win, the loser is not counted as a normal loss, and the dropped player is flagged
- Post-drop: a player-level drop; no new results are assigned, later rounds are skipped, and ranking math automatically adjusts for lower match counts
- Bye rules: a bye counts as a valid win for the player and a simulated opponent record is added to the network

### Export and tools

- Export capabilities: Excel (`.xlsx` with rankings + round details), player list images, and full event JSON for backup and re-import
- Error boundary: a global error wrapper shows recovery options and preserves data
- Other features: test mode, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z or Ctrl+Y redo, preview modal optimization, responsive UI, and accessibility labels

## Quick Start

```bash
# install dependencies
npm install

# local development
npm run dev

# type check
npm run check

# run tests
npm test

# run tests with coverage thresholds
npm run test:coverage

# browser smoke test (requires local Chrome or Edge)
npm run smoke

# offline PWA test
npm run smoke:offline

# visual regression check
npm run visual:check

# production build
npm run build
```

The build output is placed in `dist/`, and the app can be deployed to any static hosting provider such as GitHub Pages, Vercel, or Nginx.

## Deploy to GitHub Pages

The project includes GitHub Pages deployment configuration. The repository root contains `.github/workflows/deploy.yml`, which builds and deploys automatically when commits are pushed to `main`.

### Manual local deployment

```bash
npm install
npm run build
npm run deploy
```

If you are using a public repository on GitHub, the app will be available at:

- `https://yyt43.github.io/match-statistic/`

If the repository name differs, update the `homepage` field in `package.json` and the `base` setting in `vite.config.ts` accordingly.

## Pairing Rules

The Swiss pairing follows these rules (see the in-app help for the full explanation):

| # | Rule | Description |
| -- | ----- | ----------- |
| 1 | First round randomization | All active players are shuffled and paired; an odd number creates a bye |
| 2 | No repeated matchups | Players are not paired twice against the same opponent |
| 3 | Down-group prioritization | players with down markers are prioritized before other group members |
| 4 | Up-group prioritization | players with up markers are prioritized when matching against higher-score groups |
| 5 | Marker compensation | players gain a priority after being matched up or down, then the marker resets |
| 6 | Secondary fallback | if everyone is marked, the top or bottom-ranked player receives a second chance |
| 7 | Final bye | unpaired players at the end of the process receive a bye |
| 8 | Bye scoring | byes are scored automatically based on format (BO1=1-0, BO3=2-0, etc.) |
| 9 | In-group strategy | fold pairing is tried first, then exhaustive backtracking, then group shifting |
| 10 | Ordered down-group processing | internal matches are prioritized before cross-group matching |

## Ranking Rules

When multiple players share the same record, rankings use the following default tiebreak chains. Before the event starts, the format settings can use a preset or a custom metric order.

### BO1 format

```
Wins -> SOS -> SOSOS -> points -> name
```

### BO3 / BO5 / BO7 formats

```
Wins -> SOS -> player game win rate -> opponent game win rate -> points -> name
```

### Playoff rules

When all regular tiebreak values are equal, players in each tied group are paired separately. Playoff matches may be replayed against players already met during the regular stage:

- Two players: direct playoff final, may replay if needed
- Three players: a single elimination bracket is generated; the waiting player does not receive an automatic win
- Four players: first round pairs winners and losers separately for placements
- More than four players: manual rules should be applied by the organizer

Final rankings are decided by playoff results; they are not based on playoff wins alone. If the first match result is changed, the affected subsequent playoff bracket is cleared and can be recovered after save or reload.

## Related Links

- [GitHub Repository](https://github.com/yyt43/match-statistic)
- [Developer email](mailto:2845850691@qq.com)
- [Developer on Bilibili](https://space.bilibili.com/526320039)
- [Live Demo](https://yyt43.github.io/match-statistic/)
- [CHANGELOG](CHANGELOG.md)

## License

This project is distributed under the MIT License.
