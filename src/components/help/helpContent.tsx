import {
  ArrowLeftRight,
  Database,
  Download,
  Eye,
  FileUp,
  FlaskConical,
  GripVertical,
  History,
  Keyboard,
  Layers,
  Shield,
  ShieldCheck,
  Swords,
  Trophy,
  UserCog,
  Users,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { AppLanguage } from '../../i18n/data';

/**
 * 帮助页文案。中文与英文是两份独立内容（第二套 i18n），
 * 因此每条内容都带稳定 id，由 helpContent.test.ts 保证两侧 id/顺序/数量一致。
 */
export interface HelpFeature {
  id: string;
  icon: ReactNode;
  title: string;
  description: string;
}

export interface HelpStep {
  id: string;
  title: string;
  items: string[];
}

/** 案例教学：一个完整设置案例，按步骤说明怎么填。 */
export interface HelpCase {
  id: string;
  title: string;
  summary: string;
  steps: string[];
}

export interface HelpRule {
  title: string;
  text: string;
}

export interface HelpFaq {
  question: string;
  answer: string;
}

export interface HelpShortcutGroup {
  title: string;
  items: Array<{
    keys: string;
    description: string;
  }>;
}

export interface HelpCopy {
  close: string;
  subtitle: string;
  features: string;
  featureItems: HelpFeature[];
  shortcuts: string;
  shortcutGroups: HelpShortcutGroup[];
  shortcutNote: string;
  quickStart: string;
  steps: HelpStep[];
  caseStudy: string;
  caseStudies: HelpCase[];
  rules: string;
  swissRules: string;
  swissRuleItems: HelpRule[];
  swissRankingRules: string;
  swissRankingRuleItems: HelpRule[];
  eliminationRules: string;
  eliminationRuleItems: string[];
  storage: string;
  storageItems: string[];
  faq: string;
  faqItems: HelpFaq[];
  disclaimer: string;
  disclaimerItems: string[];
  links: string;
  github: string;
  bilibili: string;
  email: string;
  contact: string;
  footer: string;
}

export const HELP_CONTENT_ZH: HelpCopy = {
  close: '关闭帮助页面',
  subtitle: '专业比赛管理与成绩统计工具',
  features: '功能概览',
  featureItems: [
    { id: 'multi-group', icon: <Users className="w-5 h-5" />, title: '多小组管理', description: '支持 1-20 个小组独立配置和开赛；编号范围为 A01-Z99，缺失时可一键补齐且不覆盖已有编号。' },
    { id: 'player-overview', icon: <Eye className="w-5 h-5" />, title: '选手总览', description: '开赛前集中核对名单，自动检测重名和空小组，支持搜索与复制。' },
    { id: 'roster-management', icon: <UserCog className="w-5 h-5" />, title: '名单管理', description: '逐个修改选手，或从文本、Excel、CSV、TXT 批量导入。' },
    { id: 'player-profiles', icon: <UserCog className="w-5 h-5" />, title: '选手档案', description: '支持通用模板和诗意杯模板，分别维护选手编号、9 位 UID 和 QQ。' },
    { id: 'dual-format', icon: <Swords className="w-5 h-5" />, title: '比赛赛制', description: '双败使用固定标准签表，自动计算轮数，胜者组和败者组可分别设置逐轮局数，并设置总决赛方式；自定义签表可从空白或双败模板开始，自由编辑对阵来源、轮次、局制和名次。选手区只显示可编辑的选手档案；双败签表按胜者组、败者组和总决赛分区显示，大签表按区域横向展开，跨区晋级与落败对应表显示在右上角空白处。' },
    { id: 'result-import', icon: <FileUp className="w-5 h-5" />, title: '赛果导入', description: '导入赛果表（XLSX、XLS 或 CSV），系统按选手编号匹配比赛，核对预览后写入结果。' },
    { id: 'bracket-edit', icon: <ArrowLeftRight className="w-5 h-5" />, title: '签表调整', description: '单败、双败和自定义签表开赛前都可恢复名单顺序、随机重抽、交换签位或指定选手/轮空；确认后完整签表锁定，双败仍按固定的胜败组路线推进。' },
    { id: 'live-rankings', icon: <Trophy className="w-5 h-5" />, title: '实时排名', description: '自动计算胜率、对手胜率、局胜率，并展示淘汰、弃赛和加赛状态。' },
    { id: 'event-types', icon: <Layers className="w-5 h-5" />, title: '赛事类型', description: '首页选择单阶段赛事或多阶段赛事；多阶段设置页可以从空白搭建，也可以套用内置的诗意杯 S3、诗意杯 S4 或共鸣杯预设。单阶段沿用原有工作区，多阶段额外记录赛段、晋级与固定签位。' },
    { id: 'stage-advancement', icon: <ShieldCheck className="w-5 h-5" />, title: '赛段晋级', description: '赛段打完后「计算晋级」得到预览，裁判确认才写入下游赛段；可回退。上游未确认时下游不能开赛，下游已开赛时上游赛果锁定。' },
    { id: 'landing-arrangement', icon: <GripVertical className="w-5 h-5" />, title: '接收名单落位', description: '晋级去向决定谁晋级，落位决定他们到达后怎么排：先选顺序（顺序填入 / 种子分散 / 手动指定签位），再选同组处理（不特殊处理 / 首轮回避同组 / 组内按名次配对），组内按名次配对时还能选「配不成对的」：留在本赛段占一个轮空位，或直接晋级下一赛段。落位在接收方赛段的「接收名单落位」里配置，来源赛段只显示摘要与跳转。' },
    { id: 'export-tools', icon: <Download className="w-5 h-5" />, title: '导出工具', description: '排行榜、对阵表和总表可导出为 PNG 或 Excel，并包含选手编号与 UID；双败/自定义图签表图片导出为连线签表图，未完成赛段不显示最终名次头衔；多阶段赛事的工作表名带赛段，并附「最终名次」「晋级记录」工作表，图片导出可选最终名次视图；赛事数据可导出为 JSON。' },
    { id: 'local-backup', icon: <Database className="w-5 h-5" />, title: '本地双备份', description: '主键与备份键双重保存；每轮完赛还会自动创建快照。' },
    { id: 'test-mode', icon: <FlaskConical className="w-5 h-5" />, title: '测试模式', description: '可随机生成当前轮或整场赛果，双败和自定义签表也会按可进行的场次推进，用于演示、调试和导出预览。' },
    { id: 'quick-score', icon: <Keyboard className="w-5 h-5" />, title: '快速录分', description: '支持多小组同屏、搜索、筛选、具体比分键盘录入、已录比分显示和颜色反馈后跳转。' },
    { id: 'storage-health', icon: <Shield className="w-5 h-5" />, title: '存储体检', description: '检查主备数据、双存储一致性、快照和审计记录，并可安全重写修复。' },
    { id: 'drag-reorder', icon: <GripVertical className="w-5 h-5" />, title: '拖拽改序', description: '正常查看对阵时可直接拖动卡片调整显示顺序，并自动保存。' },
    { id: 'snapshot-recovery', icon: <History className="w-5 h-5" />, title: '快照恢复', description: '保留最近 5 份自动快照，也可手动创建、恢复或删除快照。' },
    { id: 'quick-actions', icon: <Keyboard className="w-5 h-5" />, title: '快捷操作', description: '使用 Ctrl/Cmd+Z 撤销上一操作，Ctrl/Cmd+Shift+Z 或 Ctrl+Y 重做。' },
    { id: 'persistent-history', icon: <History className="w-5 h-5" />, title: '持久操作历史', description: '操作历史保存在本地，刷新后可继续撤销、重做或跳转到指定状态。' },
  ],
  shortcuts: '键盘快捷键',
  shortcutGroups: [
    {
      title: '赛事工作区',
      items: [
        { keys: 'Ctrl/Cmd + K', description: '在赛事工作区打开命令面板。' },
        { keys: 'Ctrl/Cmd + S', description: '在赛事工作区保存当前赛事；只读标签页不可用。' },
        { keys: 'Ctrl/Cmd + E', description: '在赛事工作区打开 Excel 导出窗口。' },
        { keys: 'Ctrl/Cmd + Shift + S', description: '在赛事工作区导出当前赛事的 JSON 备份。' },
        { keys: 'Ctrl/Cmd + Z', description: '在赛事工作区撤销上一操作。' },
        { keys: 'Ctrl/Cmd + Shift + Z', description: '在赛事工作区重做上一操作。' },
        { keys: 'Ctrl + Y', description: '在赛事工作区重做上一操作。' },
      ],
    },
    {
      title: '快速录分弹窗（仅弹窗打开时）',
      items: [
        { keys: '1 / 2', description: '判定左侧或右侧选手直落获胜，例如 BO3 的 2-0。' },
        { keys: '3+', description: '按详细赛果按钮上的数字提示录入 2-1、3-1 等具体比分。' },
        { keys: 'D', description: '记录双负，双方均以 0-0 判负：胜场各记一负，但不增加局分与对手网络中的已打局数。' },
        { keys: 'N', description: '跳到下一场待进行比赛。' },
        { keys: '← / →', description: '切换上一场或下一场比赛。' },
      ],
    },
    {
      title: '弹窗与名称编辑',
      items: [
        { keys: 'Enter', description: '保存赛事名或小组名编辑。' },
        { keys: 'Esc', description: '关闭最上层弹窗，或取消赛事名、小组名编辑并恢复原值。' },
      ],
    },
  ],
  shortcutNote: '弹窗打开时暂停工作区快捷键。编辑文字时，撤销和重做作用于文字；保存和导出快捷键在可编辑控件内暂停。',
  quickStart: '使用说明',
  steps: [
    {
      id: 'create-tournament',
      title: '创建比赛',
      items: ['设置赛事名称和小组数量。', '配置配对方式、比赛局数和轮次。', '导入或录入选手名单，并预览核对。', '单败淘汰确认完整签表后，一键同时启动全部小组。'],
    },
    {
      id: 'record-results',
      title: '录入赛果',
      items: ['点击待进行的比赛卡片。', '选择胜负、比分、双负或赛前弃赛。', '单败、双败和自定义签表中，双负不产生胜者或败者；弃赛者不进入后续对阵，可在弃赛管理恢复。瑞士轮和单败按轮推进；双败与自定义签表双方到位即可录分。'],
    },
    {
      id: 'manage-progress',
      title: '管理进度',
      items: ['撤回按钮会按当前状态自动切换：已有赛果时清除结果并保留本轮对阵；后续轮未录分时撤回至上一轮；第一轮未录分时返回开赛前设置。', '可在弃赛管理中标记赛后弃赛或恢复选手。', '每轮完成后可查看、恢复或删除自动快照。'],
    },
    {
      id: 'multi-stage',
      title: '多阶段赛事',
      items: [
        '首页选择「多阶段赛事」进入设置页；可以从空白搭建，也可以套用内置的诗意杯 S3、诗意杯 S4 或共鸣杯预设。',
        '在设置页定义赛段顺序与赛制，设置页顶部的「起点」决定是空白还是预设。',
        '设置页的「晋级去向」决定谁晋级到哪个赛段，「接收名单落位」决定这些人到达后怎么排（顺序 / 种子分散 / 手动签位，以及同组怎么处理）。',
        '赛段打完后点「计算晋级」，确认预览后名单与固定签表写入下一赛段。',
      ],
    },
    {
      id: 'export-backup',
      title: '导出与备份',
      items: ['图片和 Excel 支持当前小组或全部小组。', '总表包含排行榜和各轮对阵。', '重要比赛后建议导出 JSON 备份。'],
    },
  ],
  caseStudy: '案例教学',
  caseStudies: [
    {
      id: 'case-swiss-to-elimination',
      title: '案例一：32 人单组瑞士轮 → 8 人单败淘汰',
      summary: '最常用的两赛段结构：先打 5 轮瑞士轮排出名次，前 8 名进入单败淘汰。',
      steps: [
        '首页进入「多阶段赛事」，起点保持「空白搭建」，赛事名填「示例赛」。',
        '赛段1：赛制选瑞士轮，小组数 1、每组人数 32、每轮局数 BO3；轮数会自动算成 5，也可以手动改成别的轮数。',
        '赛段1 的「晋级去向」：晋级到「赛段2」，选人条件选「按名次」、名次 1–2；把名次上限改成 8 即可让前 8 名全部晋级。',
        '点「+ 添加赛段」建赛段2：赛制选单败淘汰，小组数 1；「每组人数」会显示「由晋级决定」，不用改。',
        '赛段2 的「接收名单落位」：顺序填入（想打乱强弱可换成种子分散，想固定对位可换成手动指定签位）。',
        '赛段2 的逐轮局数按需设置（例如首轮 BO3、之后 BO5），规则检查通过后点「进入赛事设置」，导入名单即可开赛。',
      ],
    },
    {
      id: 'case-poetry-cup-s3',
      title: '案例二：诗意杯 S3 预设（4 组 → 突围赛 → 16 人淘汰赛）',
      summary: '点一下「诗意杯 S3 预设」就得到完整三赛段，不用从零搭；套用后每一项仍可修改。',
      steps: [
        '首页进入「多阶段赛事」，起点选「诗意杯 S3 预设」，赛事名会自动填入。',
        '赛段1 小组赛：A–D 四组、每组 32 人、5 轮 BO3；去向有两条：前 2 名→淘汰赛，3–6 名且胜场正好 4→突围赛。',
        '赛段2 突围赛：单败；「接收名单落位」是同组名次配对，3 对 6、4 对 5，配不成对的选手直接晋级淘汰赛（诗意杯 S3 实际只打 4 场）。',
        '赛段3 淘汰赛：单败、16 人；落位是手动指定签位（A1 对 D4、B2 对 C3 ……），四轮局数为 BO3 / BO5 / BO5 / BO7。',
        '只改需要改的地方：赛段名、每轮局数、晋级名次都可以调；轮数也能手动设置——单败赛段例如突围赛固定 1 轮（上限是理论轮数），瑞士轮可以直接改轮数，留空则恢复自动推导；不想动就保持预设。',
        '规则检查通过后进入赛事设置，导入 A–D 四组名单，开赛流程与单阶段赛事一致。',
      ],
    },
    {
      id: 'case-poetry-cup-s4',
      title: '案例三：诗意杯 S4（瑞士轮 → 突围 → 双败）',
      summary: '双败可全员从胜者组开打，也可像 S4 一样，胜败组各从 8 人开始。',
      steps: [
        '在多阶段赛事选择诗意杯 S4。导入 A、B 两组各 32 人，打四轮 BO3。每组前两名直通胜者组，其余至少三胜者每组最多八人进入突围，不足不补两胜者。',
        '直通线胜场及三项小分全同时加赛。突围候选超过八人时，第八名及以后和跨线完全同分者一同加赛。确认晋级前核对名单与签位；在预览中添加选手会替换其原有去向，并须填写人工调整原因。回退上游时会同时清空所有下游晋级记录。',
        '突围 BO3 首轮跨组，次轮胜者对胜者、败者对败者。2–0 进胜者组，1–1 进败者组，0–2 淘汰。',
        '新建赛事按手册 V1.1，G9 等待 G5 败者和 G1 胜者。待晋级不等于轮空：轮空只产生胜者，双空签继续传空。',
        'G1–G8 为 BO3，G9–G21 为 BO5，G22 单场 BO7，无优势、不重置。裁判处理牌组、禁用和游戏内双负，只报最终比分。',
        '标准双败保留固定场次去向，只设置总决赛方式。需要改连线时选「自定义签表」，从空白或双败模板开始编辑。自定义图也可给胜者组冠军起始比分优势，或在败者组冠军赢下首场总决赛时重置。改判前核对受影响场次；最终名次按签表确定，不按累计胜率重排。',
      ],
    },
  ],
  rules: '赛制与排名',
  swissRules: '瑞士轮配对规则',
  swissRuleItems: [
    { title: '首轮随机配对', text: '第一轮随机生成对阵，作为后续战绩分组的起点。' },
    { title: '避免重复对阵', text: '同一赛事中任意两名选手不会重复匹配。' },
    { title: '按战绩分组', text: '从第 2 轮开始按胜场分组，并在相邻战绩组之间处理上下移。' },
    { title: '优先标记与次数', text: '跨组匹配优先处理已有上下标记、匹配次数较少和排名位置合适的选手。' },
    { title: '对折与穷举', text: '组内优先对折匹配，必要时使用回溯穷举避免重复对阵。' },
    { title: '轮空规则', text: '最终无法匹配的选手轮空；轮空比分计入排名和对手胜率网络。' },
  ],
  swissRankingRules: '瑞士轮排名规则',
  swissRankingRuleItems: [
    { title: '总体顺序', text: '先比较参赛状态（正常参赛 > 已淘汰 > 已弃赛），再从胜场数和破分指标逐级排序。' },
    { title: '默认 BO1 破分链', text: '胜场数 → 对手胜率（SOS）→ 对手的对手胜率（SOSOS）→ 积分 → 加赛胜场/名次 → 姓名。' },
    { title: '默认 BO3 / BO5 / BO7 破分链', text: '胜场数 → 对手胜率（SOS）→ 本人局胜率 → 对手局胜率 → 积分 → 加赛胜场/名次 → 姓名。' },
    { title: '自定义破分链', text: '比赛开始前可在赛制管理中选择 BO1 / 多局预设，或启用自定义模式并调整指标顺序。' },
    { title: '对手胜率（SOS）', text: '按 Σ对手有效胜场 / Σ对手有效总场次聚合计算；赛前弃赛和加赛不进入该网络，轮空按 0 胜 / 1 场计入。' },
    { title: '局胜率（BO3+）', text: '本人局胜率与对手局胜率均按累计胜局 / 累计总局计算，赛前弃赛和加赛不计入。' },
    { title: '完全同分', text: '若常规破分指标全部相同，系统会标记需要加赛；加赛胜场和最终名次只用于区分名次，不改变常规小分。' },
  ],
  eliminationRules: '单败淘汰固定签表',
  eliminationRuleItems: [
    '默认按当前名单顺序排阵；8 人为 1 vs 2、3 vs 4、5 vs 6、7 vs 8，相邻两场胜者晋级相遇。',
    '开赛前可随机重抽、交换签位、指定选手或轮空；确认后签表和名单一起锁定。',
    '非 2 的幂人数优先把轮空分配给名单靠前选手，避免轮空对轮空，首轮轮空比分跟随该轮局制。',
    '后续轮次严格按固定节点填入胜者，不再重新随机配对；未进行的后续轮次不可提前录分。',
    '改判只有在后续轮次尚未产生赛果时可用；已有后续赛果时需先撤回下游结果。',
    '选手退赛保留原签位和姓名，按弃权处理，由当前对手继续晋级。',
    '撤回至开赛前可重新排阵；每轮可独立设置 BO1-BO7。',
  ],
  storage: '数据存储',
  storageItems: [
    '赛事数据优先保存在浏览器 IndexedDB 中，容量不足时兼容 localStorage 回退。',
    '主数据和备份数据会分别保存，主数据损坏时可自动恢复。',
    '多个标签页打开时只有一个可编辑，其他标签页自动进入只读状态。',
    '撤销和重做历史保存在本地，可用于刷新后的继续操作或恢复历史状态。',
    '快照保存在浏览器内，清除浏览器数据会一并删除。',
    '跨设备迁移或长期保存请导出 JSON 文件。',
  ],
  faq: '常见问题',
  faqItems: [
    { question: '如何修改已录入的比赛结果？', answer: '可直接修改当前比赛结果，也可以使用 Ctrl/Cmd+Z 撤销上一操作；撤回按钮已有赛果时保留本轮对阵并清空结果，未录分时则撤回至上一轮或开赛前设置。' },
    { question: '为什么比赛开始后不能导入？', answer: '为避免覆盖进行中的数据，导入会禁用；请先重置赛事，再导入新的 JSON 文件。' },
    { question: 'Excel 如何识别选手姓名？', answer: '系统会优先识别姓名、Name、Player 等表头，也可在导入前手动指定列。' },
    { question: '快照和 JSON 导出有什么区别？', answer: '快照适合浏览器内快速回滚；JSON 文件适合长期备份和跨设备迁移。' },
    { question: '为什么排行榜导出会被限制？', answer: '为保证同一小组选手比赛场数一致，排行榜和总表需要本轮全部完赛。对阵表不受此限制。' },
    { question: '加赛会影响常规排名吗？', answer: '加赛只用于区分名次，不计入对手胜率、对手对手胜率和局胜率等常规小分。' },
    { question: '为什么突围赛或淘汰赛开不了赛？', answer: '下游赛段需要上游先确认晋级。请先在上一赛段的「赛段晋级」面板里计算并确认，名单写入后即可开赛。' },
    { question: '为什么小组赛的赛果改不了了？', answer: '上游晋级已确认且下游赛段已开赛时，上游赛果会锁定。需要修改时先清空下游赛段并回退晋级，改完上游赛果后重新确认晋级。' },
    { question: '淘汰赛的签位是随机的吗？', answer: '诗意杯 S3 和共鸣杯的新建预设使用同一组固定签位：A1-B4、C2-D3、B1-C4、D2-A3、C1-D4、A2-B3、D1-A4、B2-C3。确认晋级时按小组名次自动排好，人数不足按实际人数轮空、不补位。' },
    { question: '为什么下游签表的人数和我预计的不一样？', answer: '如果用「按胜场」选人，晋级人数取决于赛果（例如要求至少 4 胜，可能 10 人也可能 12 人）。签表和轮数会按实际到达人数生成；想固定人数时，在这条去向的「跨组取」里填上限。' },
    { question: '突围赛为什么只打几场？', answer: '按名次配对时，可配对的人数是奇数或有名次空缺，就会有人配不成对。0.7.3 起「配不成对的」默认直接晋级下一赛段，不再在本赛段占一个轮空位，所以突围赛只保留真正要打的场次；想恢复旧行为，在接收方赛段的「配不成对的」里选「本赛段轮空占位」。' },
    { question: '晋级去向里为什么没有落位选项？', answer: '落位属于接收方赛段：在目标赛段的「接收名单落位」里配置；来源赛段的去向行只显示「落位：…」摘要，点「在『赛段2』设置」可以直接跳过去。' },
    { question: '首页导入 JSON 会认错赛事类型吗？', answer: '不会，类型取自文件内容，单阶段、多阶段、诗意杯 S3、诗意杯 S4、共鸣杯自动匹配；当前已有赛事时会先提示识别结果并确认替换。旧版存档若缺少组内名次配对的落单去向，会提示按直接晋级下一赛段处理。' },
  ],
  disclaimer: '免责声明',
  disclaimerItems: [
    '本系统基于特定的瑞士轮配对算法与排名规则设计，不一定适用于所有赛事规则。',
    '正式比赛前建议使用测试模式模拟完整赛程，并结合实际规则核对配对和排名结果。',
  ],
  links: '相关链接',
  github: 'GitHub 项目地址',
  bilibili: '开发者 B 站主页',
  email: '开发者邮箱',
  contact: '如有 Bug 反馈、功能建议或规则讨论，欢迎发送邮件联系开发者（ShiyiPai）。',
  footer: '诗意 · 比赛战绩统计系统 · 本地数据存储 · 无需联网',
};

export const HELP_CONTENT_EN: HelpCopy = {
  close: 'Close help page',
  subtitle: 'Tournament management, pairings, rankings, backups, and exports',
  features: 'Features',
  featureItems: [
    { id: 'multi-group', icon: <Users className="w-5 h-5" />, title: 'Multi-group management', description: 'Configure and run 1-20 groups. Codes use A01-Z99, and missing codes can be filled without overwriting existing ones.' },
    { id: 'player-overview', icon: <Eye className="w-5 h-5" />, title: 'Player overview', description: 'Validate every roster before play, with duplicate and empty-group detection, search, and copy tools.' },
    { id: 'roster-management', icon: <UserCog className="w-5 h-5" />, title: 'Roster management', description: 'Edit players individually or import from text, Excel, CSV, and TXT files.' },
    { id: 'player-profiles', icon: <UserCog className="w-5 h-5" />, title: 'Player profiles', description: 'Support generic and Poetry Cup templates, tracking player codes, 9-digit UIDs, and QQ numbers per player.' },
    { id: 'dual-format', icon: <Swords className="w-5 h-5" />, title: 'Formats', description: 'Double elimination uses a fixed standard bracket with automatic rounds, separate per-round match lengths for the winners and losers brackets, and grand-final options. Custom brackets start blank or from the double-elimination template and allow editing sources, rounds, match lengths, and placements. The players panel contains editable participant profiles only; large brackets wrap into compact horizontal regions and place the cross-region progression/drop mapping in the top-right blank area.' },
    { id: 'result-import', icon: <FileUp className="w-5 h-5" />, title: 'Result import', description: 'Import a results file (XLSX, XLS, or CSV). The app uses participant codes to find the corresponding matches. Review the preview before applying results.' },
    { id: 'bracket-edit', icon: <ArrowLeftRight className="w-5 h-5" />, title: 'Bracket editing', description: 'Before play, single elimination, double elimination, and custom brackets can reset to roster order, redraw, swap slots, or assign a player/bye. Confirmation locks the opening slots; double elimination still follows its fixed upper/lower routes.' },
    { id: 'live-rankings', icon: <Trophy className="w-5 h-5" />, title: 'Live rankings', description: 'Track win rate, opponent win rate, game win rate, eliminations, drops, and playoffs.' },
    { id: 'event-types', icon: <Layers className="w-5 h-5" />, title: 'Event types', description: 'Pick single-stage or multi-stage on the home page; the multi-stage setup page starts blank or loads a Poetry Cup S3, Poetry Cup S4, or Resonance Cup preset. Single-stage keeps the previous workspace; multi-stage also tracks stages, advancement, and fixed seeds.' },
    { id: 'stage-advancement', icon: <ShieldCheck className="w-5 h-5" />, title: 'Stage advancement', description: 'Calculate a preview after a stage finishes, then confirm to write it into downstream stages; reverting is supported. Downstream stages cannot start before the upstream confirmation, and upstream results lock once the downstream stage starts.' },
    { id: 'landing-arrangement', icon: <GripVertical className="w-5 h-5" />, title: 'Arrival arrangement', description: 'Destinations decide who advances; the arrangement decides how they line up on arrival. First the order (in order / seeded spread / pinned slots), then the same-group handling (no special rule / avoid round 1 / pair by rank). Pairing by rank also asks what to do with an unpaired player: keep a bye slot here, or advance it straight to the next stage. It is configured on the receiving stage under "Arrival arrangement"; the source stage only shows a summary and a jump link.' },
    { id: 'export-tools', icon: <Download className="w-5 h-5" />, title: 'Export tools', description: 'Export rankings, match tables, and summaries as PNG or Excel with participant codes and UIDs. Double-elimination/custom graph bracket images export as connector-line brackets, and unfinished stages do not show final-placement titles. Multi-stage sheet names carry the stage and add final-standings and advancement sheets, and the image export offers a standings view; tournament data exports as JSON.' },
    { id: 'local-backup', icon: <Database className="w-5 h-5" />, title: 'Local backups', description: 'Primary and backup storage keys protect local data, with automatic snapshots after each round.' },
    { id: 'test-mode', icon: <FlaskConical className="w-5 h-5" />, title: 'Test mode', description: 'Generate random current-round or full-event results. Double-elimination and custom brackets advance through ready matches too.' },
    { id: 'quick-score', icon: <Keyboard className="w-5 h-5" />, title: 'Quick score entry', description: 'View multiple groups together, search, filter, enter detailed keyboard scores, view recorded scores, and advance after clear feedback.' },
    { id: 'storage-health', icon: <Shield className="w-5 h-5" />, title: 'Storage health', description: 'Inspect primary and backup records, mirrors, snapshots, and audit data with safe rewrite repair.' },
    { id: 'drag-reorder', icon: <GripVertical className="w-5 h-5" />, title: 'Drag to reorder', description: 'Reorder match cards in normal view; the new display order is saved automatically.' },
    { id: 'snapshot-recovery', icon: <History className="w-5 h-5" />, title: 'Snapshot recovery', description: 'Keep up to five automatic snapshots, or create, restore, and delete snapshots manually.' },
    { id: 'quick-actions', icon: <Keyboard className="w-5 h-5" />, title: 'Quick actions', description: 'Undo with Ctrl/Cmd+Z and redo with Ctrl/Cmd+Shift+Z or Ctrl+Y.' },
    { id: 'persistent-history', icon: <History className="w-5 h-5" />, title: 'Persistent history', description: 'Undo and redo history survives refresh and can be restored or cleared.' },
  ],
  shortcuts: 'Keyboard shortcuts',
  shortcutGroups: [
    {
      title: 'Tournament workspace',
      items: [
        { keys: 'Ctrl/Cmd + K', description: 'Open the command palette in the tournament workspace.' },
        { keys: 'Ctrl/Cmd + S', description: 'Save the current tournament in the workspace. Unavailable in read-only tabs.' },
        { keys: 'Ctrl/Cmd + E', description: 'Open the Excel export dialog in the workspace.' },
        { keys: 'Ctrl/Cmd + Shift + S', description: 'Export a JSON backup of the current tournament from the workspace.' },
        { keys: 'Ctrl/Cmd + Z', description: 'Undo the previous operation in the workspace.' },
        { keys: 'Ctrl/Cmd + Shift + Z', description: 'Redo the previous operation in the workspace.' },
        { keys: 'Ctrl + Y', description: 'Redo the previous operation in the workspace.' },
      ],
    },
    {
      title: 'Quick score entry dialog (only while open)',
      items: [
        { keys: '1 / 2', description: 'Record a straight-set win for the left or right player, such as 2-0 in BO3.' },
        { keys: '3+', description: 'Use the number shown on a detailed result button to record scores such as 2-1 or 3-1.' },
        { keys: 'D', description: 'Record a 0-0 double loss for both players: each gets a loss, while the score adds no played games to game rates or opponent networks.' },
        { keys: 'N', description: 'Jump to the next pending match.' },
        { keys: '← / →', description: 'Switch to the previous or next match.' },
      ],
    },
    {
      title: 'Dialogs and name editing',
      items: [
        { keys: 'Enter', description: 'Save the current tournament or group name edit.' },
        { keys: 'Esc', description: 'Close the topmost dialog, or cancel a tournament or group name edit and restore its previous value.' },
      ],
    },
  ],
  shortcutNote: 'Workspace shortcuts pause while a dialog is open. Undo and redo apply to text while editing it. Save and export shortcuts pause inside editable controls.',
  quickStart: 'Quick start',
  steps: [
    {
      id: 'create-tournament',
      title: 'Create the tournament',
      items: ['Set the tournament name and number of groups.', 'Configure pairing type, match length, and rounds.', 'Import players or enter names, then verify the preview.', 'For elimination groups, confirm every bracket, then start all groups together.'],
    },
    {
      id: 'record-results',
      title: 'Record results',
      items: ['Select a pending match card.', 'Choose a winner, score, double-loss, or pre-drop.', 'Swiss and single elimination advance by round. In double elimination and custom brackets, score any ready match.'],
    },
    {
      id: 'manage-progress',
      title: 'Manage progress',
      items: ['The undo action adapts automatically: it clears entered results while keeping the current pairings, returns an empty later round to the previous round, or returns an empty first round to setup.', 'Mark post-drops or restore players in dropout management.', 'Review, restore, or delete automatic snapshots after each round.'],
    },
    {
      id: 'multi-stage',
      title: 'Multi-stage events',
      items: ['Choose "Multi-stage event" on the home page; start from a blank setup or load the built-in Poetry Cup S3, Poetry Cup S4, or Resonance Cup preset.', 'Define stage order and formats on the setup page; the "Start from" switch at the top decides blank vs. preset.', 'On the setup page, "Advancement destinations" decides who moves to which stage, and "Arrival arrangement" decides how they line up once they arrive (order, seeded spread, pinned slots, plus same-group handling).', 'After a stage finishes, use "Calculate advancement", review the preview, then write the roster and fixed seeds into the next stage.'],
    },
    {
      id: 'export-backup',
      title: 'Export and back up',
      items: ['Export images and Excel for one group or all groups.', 'Summary files include rankings and every completed round.', 'Export a JSON backup after important matches.'],
    },
  ],
  caseStudy: 'Worked examples',
  caseStudies: [
    {
      id: 'case-swiss-to-elimination',
      title: 'Example 1: 32-player Swiss → top 8 single elimination',
      summary: 'The most common two-stage shape: play five Swiss rounds, then send the top 8 into a single-elimination bracket.',
      steps: [
        'Open "Multi-stage event" from the home page, keep the start point on "Blank setup", and name the event "Example".',
        'Stage 1: choose Swiss, 1 group, 32 players per group, BO3 per round; the round count is derived automatically as 5.',
        'Stage 1 "Advancement destinations": advance to "Stage 2" and keep the condition on "by rank" with ranks 1–2; raise the upper rank to 8 so the top 8 all advance.',
        'Press "+ Add stage" for stage 2: choose single elimination and 1 group; "players per group" shows "decided by advancement", leave it as is.',
        'Stage 2 "Arrival arrangement": in order (switch to seeded spread to separate strong players, or pinned slots for fixed pairings).',
        'Set stage 2 series per round if needed (for example BO3 first, then BO5); once the rule check passes, enter the event setup and import the roster.',
      ],
    },
    {
      id: 'case-poetry-cup-s3',
      title: 'Example 2: Poetry Cup S3 preset (4 groups → breakout → 16-player playoffs)',
      summary: 'One click loads the full three-stage template; every field stays editable afterwards.',
      steps: [
        'Open "Multi-stage event" and set the start point to "Poetry Cup S3 preset"; the event name is filled in for you.',
        'Stage 1 group stage: groups A–D, 32 players each, 5 Swiss rounds, BO3; two destinations: ranks 1–2 → playoffs, ranks 3–6 with exactly 4 wins → breakout stage.',
        'Stage 2 breakout stage: single elimination; its arrival arrangement pairs same-group ranks 3 vs 6 and 4 vs 5, and anyone without a pair advances straight to the playoffs (Poetry Cup S3 ends up with 4 matches).',
        'Stage 3 playoffs: single elimination, 16 players, pinned slots (A1 vs D4, B2 vs C3, …) and series BO3 / BO5 / BO5 / BO7.',
        'Only change what you need: stage names, series per round, advancement ranks. Elimination rounds are editable too (for example the breakout stage stays at one round); leave the field empty to estimate from arrivals. Otherwise keep the preset.',
        'Once the rule check passes, enter setup, import the four A–D rosters, and run the event like a single-stage event.',
      ],
    },
    {
      id: 'case-poetry-cup-s4',
      title: 'Example 3: Poetry Cup S4 (Swiss → breakout → double elimination)',
      summary: 'Start everyone in the upper bracket or, as in S4, start eight players in each bracket.',
      steps: [
        'Select Poetry Cup S4 in multi-stage setup. Import groups A and B with 32 players each for four BO3 Swiss rounds. The top two per group go straight to the upper bracket. Take up to eight remaining players with at least three wins per group for breakout. Do not fill vacancies with two-win players.',
        'Play off exact ties on wins and all three tiebreakers at the direct cut. For more than eight breakout candidates, include eighth place onward and anyone tied across the cut. Check slots before confirming advancement; adding a player in the preview replaces that player’s previous destination and requires a reason for the manual change. Reverting an upstream stage also clears all downstream advancement records.',
        'The BO3 breakout starts across groups, then pairs winners against winners and losers against losers. A 2–0 record leads to the upper bracket, 1–1 to the lower bracket, and 0–2 to elimination.',
        'In new events under V1.1, G9 needs the loser of G5 and the winner of G1. Pending is not a bye. A bye produces no loser; two empty slots pass no player onward.',
        'A double loss leaves both routes empty. Forfeiting players leave the bracket and can be reinstated in withdrawal management. G1–G8 are BO3, G9–G21 are BO5, and G22 is one BO7 without an advantage or reset. Referees handle decks, bans, and in-game double losses. Enter only the final match score.',
        'Standard double elimination keeps its match routes fixed and only exposes grand-final rules. Choose a custom bracket to change connections, starting blank or from the double-elimination template. Custom graphs can also give the upper finalist a score advantage or reset if the lower finalist wins the first final. Review affected matches before reversing a result. Placements follow the bracket, not overall win rates.',
      ],
    },
  ],
  rules: 'Formats and rankings',
  swissRules: 'Swiss pairing rules',
  swissRuleItems: [
    { title: 'Random first round', text: 'Round one is randomly paired and establishes the first score groups.' },
    { title: 'No repeat pairings', text: 'Two players never face each other twice in the same tournament.' },
    { title: 'Score groups', text: 'From round two onward, players are grouped by wins and matched across adjacent score groups when needed.' },
    { title: 'Priority and balance', text: 'Cross-group matching prefers existing up/down markers, fewer previous moves, and suitable rank positions.' },
    { title: 'Fold and search', text: 'Groups first attempt fold pairing, then backtracking to avoid repeat opponents.' },
    { title: 'Byes', text: 'Any remaining unmatched player receives a bye; bye games count toward rankings and opponent-rate calculations.' },
  ],
  swissRankingRules: 'Swiss ranking rules',
  swissRankingRuleItems: [
    { title: 'Overall order', text: 'First compare participation status (active > eliminated > dropped), then sort by wins and the applicable tiebreak chain.' },
    { title: 'Default BO1 tiebreak chain', text: 'Wins → opponent win rate (SOS) → opponents-of-opponents win rate (SOSOS) → points → playoff wins/placement → name.' },
    { title: 'Default BO3 / BO5 / BO7 tiebreak chain', text: 'Wins → opponent win rate (SOS) → personal game win rate → opponent game win rate → points → playoff wins/placement → name.' },
    { title: 'Custom tiebreak chain', text: 'Before the event starts, choose a BO1 / multi-game preset or enable custom mode and reorder the metrics.' },
    { title: 'Opponent win rate (SOS)', text: 'Calculated as Σ opponent wins / Σ opponent games. Pre-match drops and playoffs are excluded; a bye contributes 0 wins over 1 game.' },
    { title: 'Game rates (BO3+)', text: 'Personal and opponent game win rates use total games won / total games played. Pre-match drops and playoffs are excluded.' },
    { title: 'Exact ties', text: 'If every regular tiebreak metric is identical, the app marks the players as requiring a playoff. Playoff wins and final placement never change regular tiebreak metrics.' },
  ],
  eliminationRules: 'Fixed single-elimination bracket',
  eliminationRuleItems: [
    'The default bracket follows current roster order. With eight players: 1 vs 2, 3 vs 4, 5 vs 6, 7 vs 8, with adjacent winners meeting in the next round.',
    'Before play, redraw, swap slots, or assign players and byes. Confirmation locks the bracket and roster together.',
    'For non-power-of-two fields, byes go to the earliest roster positions first and never face each other. A first-round bye uses that round\'s match format.',
    'Later rounds always receive winners at fixed nodes and are never randomly repaired. Future rounds cannot be scored early.',
    'A completed result can be changed only before any downstream result exists; undo those results first when later rounds have been played.',
    'A withdrawn player keeps the original slot and name, is treated as a forfeit, and the opponent advances.',
    'Returning to setup unlocks bracket editing. Each round can use a different BO1-BO7 setting.',
  ],
  storage: 'Data storage',
  storageItems: [
    'Tournament data is stored primarily in browser IndexedDB, with localStorage retained as a compatibility fallback.',
    'Primary and backup records are stored separately for automatic recovery.',
    'When multiple tabs are open, one remains editable and the others become read-only.',
    'Undo and redo history is stored locally so it can be used again after refresh.',
    'Snapshots remain in the browser and are removed when browser data is cleared.',
    'Use JSON export for long-term backup or moving to another device.',
  ],
  faq: 'FAQ',
  faqItems: [
    { question: 'How do I correct an entered result?', answer: 'Edit the current match directly, use Ctrl/Cmd+Z for the last operation, or use the context-aware undo action: it keeps current pairings when results exist, or returns an empty later round to the previous round or setup.' },
    { question: 'Why is import disabled after the tournament starts?', answer: 'This prevents active data from being overwritten. Reset the tournament before importing a new JSON file.' },
    { question: 'How does Excel import detect player names?', answer: 'The app prioritizes headers such as Name, Player, and 姓名, and you can choose the column manually before import.' },
    { question: 'What is the difference between snapshots and JSON export?', answer: 'Snapshots are quick in-browser rollback points. JSON files are portable and better for long-term storage.' },
    { question: 'Why is ranking export restricted?', answer: 'Rankings and summaries require every match in the round to be complete so players have comparable game counts. Match-table export is unrestricted.' },
    { question: 'Do playoffs affect regular rankings?', answer: 'No. Playoffs only separate tied placements and do not change opponent rates or other regular tiebreak metrics.' },
    { question: 'Why can a breakout or playoff stage not start?', answer: 'A downstream stage needs the upstream advancement to be confirmed first. Calculate and confirm it in the stage-advancement panel, then the roster is written and the stage can start.' },
    { question: 'Why can group-stage results no longer be edited?', answer: 'Once the advancement is confirmed and the downstream stage has started, upstream results lock. Clear the downstream stage, revert the advancement (which also clears all downstream advancement records), edit the results, then confirm again.' },
    { question: 'Are playoff seeds random?', answer: 'New Poetry Cup S3 and Resonance Cup presets use the same fixed seeds: A1-B4, C2-D3, B1-C4, D2-A3, C1-D4, A2-B3, D1-A4, B2-C3. They are filled from the group standings on confirmation, with byes when fewer players qualify.' },
    { question: 'Why does the downstream bracket have a different size than I expected?', answer: 'With "by wins" selection the number of advancers depends on results (requiring at least 4 wins may send 10 or 12 players). The bracket and round count are generated from the actual headcount; fill in "best N across groups" on that destination if you need a fixed number.' },
    { question: 'Why does the breakout stage only have a few matches?', answer: 'With rank pairing, an odd pool or a missing rank leaves someone without a partner. Since 0.7.3 the default is to advance that player straight to the next stage instead of parking them in a bye slot here, so only real matches remain; switch "Unpaired players" back to "bye slot in this stage" to restore the old behaviour.' },
    { question: 'Why is there no arrangement control in the destination row?', answer: 'The arrangement belongs to the receiving stage: configure it in that stage\'s "Arrival arrangement" section. The destination row only shows a summary such as "Arrangement: seeded spread" plus a "Set in …" link that jumps there.' },
    { question: 'Can the home-page JSON import pick the wrong event type?', answer: 'No. The type comes from the file contents, so single-stage, multi-stage, Poetry Cup S3, Poetry Cup S4, and Resonance Cup are matched automatically; an existing event triggers a confirmation with the detected type. If a legacy backup lacks the unpaired-player policy for rank pairing, import warns that those players will advance to the next stage.' },
  ],
  disclaimer: 'Disclaimer',
  disclaimerItems: [
    'This application implements a specific Swiss pairing model and ranking system that may not match every tournament ruleset.',
    'Before formal use, simulate a complete event in test mode and verify pairings and rankings against your own rules.',
  ],
  links: 'Links',
  github: 'GitHub project',
  bilibili: 'Developer Bilibili',
  email: 'Developer email',
  contact: 'For bug reports, feature requests, or rule discussions, email the developer (ShiyiPai).',
  footer: 'Poetic · Tournament Results System · Local-only data storage',
};

export const helpContent: Record<AppLanguage, HelpCopy> = {
  zh: HELP_CONTENT_ZH,
  en: HELP_CONTENT_EN,
};
