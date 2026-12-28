import type {
  CaptureItem,
  ItemKind,
  ItemLane,
  ItemPriority,
  ItemSpace,
  StepEntry,
} from '../types';

export interface ParsedCapture {
  title: string;
  note: string;
  lane: ItemLane;
  kind: ItemKind;
  space: ItemSpace;
  priority: ItemPriority;
  person: string;
  source: string;
  remindAt: string;
  remindLabel: string;
  steps: string;
  detectedReasons: string[];
}

export interface SmartCommandPatch {
  patch: Partial<Omit<CaptureItem, 'id' | 'ownerId' | 'createdAt'>>;
  summary: string[];
}

const PERSON_STOPWORDS = new Set([
  '一下',
  '一个',
  '这个',
  '那个',
  '大家',
  '自己',
  '别人',
  '对方',
  '这里',
  '那边',
  '今天',
  '明天',
  '后天',
  '今晚',
  '上午',
  '下午',
  '晚上',
  '现在',
  '马上',
  '立刻',
  '顺便',
  '记得',
  '确认',
  '回复',
  '消息',
  '信息',
  '东西',
  '事情',
  '文件',
  '文档',
  '报价',
  '合同',
  '方案',
  '项目',
  '会议',
  '时间',
  '问题',
  '数据',
  '系统',
  '账号',
  '密码',
  '微信',
  '飞书',
  '钉钉',
  '电话',
  '邮件',
  '群里',
]);

const WORK_KEYWORDS =
  /(合同|报价|发票|报销|项目|客户|汇报|周报|日报|会议|开会|上线|发布|需求|评审|方案|接口|代码|文档|同事|老板|领导|经理|总|财务|人事|法务|审批|邮件|飞书|钉钉|企微|群里|测试|线上|排期|工单|PPT|PR|API|Bug|SDK|client|meeting|deploy|invoice|review|report|deck|sync|jira|slack)/i;

const LIFE_KEYWORDS =
  /(买菜|买点|超市|快递|取件|外卖|猫粮|狗粮|宠物|医院|体检|挂号|看病|吃药|物业|水电|燃气|房租|还款|信用卡|健身|跑步|机票|高铁|酒店|旅游|晚饭|午饭|聚餐|爸妈|妈妈|爸爸|家人|老婆|老公|孩子|学校|家里|打扫|缴费|洗车|加油|理发|生日|礼物|牛奶|水果|grocery|groceries|gym|doctor|flight|dentist|rent|laundry)/i;

const SOURCE_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(微信|wechat)/i, label: '微信' },
  { pattern: /(飞书|lark|feishu)/i, label: '飞书' },
  { pattern: /(钉钉|dingtalk)/i, label: '钉钉' },
  { pattern: /(企微|企业微信)/i, label: '企微' },
  { pattern: /(电话|来电|call\b)/i, label: '电话' },
  { pattern: /(邮件|邮箱|email|gmail)/i, label: '邮件' },
  { pattern: /(当面|口头|刚才聊)/i, label: '当面' },
  { pattern: /(slack)/i, label: 'Slack' },
  { pattern: /(whatsapp)/i, label: 'WhatsApp' },
  { pattern: /(群里)/i, label: '群消息' },
];

export function buildPresetRemindAt(
  preset: '30m' | '2h' | 'tonight' | 'tomorrow9'
): string {
  const now = new Date();
  if (preset === '30m') {
    const d = new Date(now.getTime() + 30 * 60 * 1000);
    d.setSeconds(0, 0);
    return d.toISOString();
  }
  if (preset === '2h') {
    const d = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    d.setSeconds(0, 0);
    return d.toISOString();
  }
  if (preset === 'tonight') {
    const d = new Date(now);
    d.setHours(18, 0, 0, 0);
    if (d.getTime() <= now.getTime() + 15 * 60 * 1000) {
      d.setHours(21, 0, 0, 0);
    }
    if (d.getTime() <= now.getTime() + 15 * 60 * 1000) {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    }
    return d.toISOString();
  }
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

function parseChineseHour(period: string | undefined, rawHour: number): number {
  let h = rawHour;
  if (period && /(下午|晚上|傍晚|晚|pm)/i.test(period) && h < 12) {
    h += 12;
  } else if (period && /(中午)/.test(period) && h < 11) {
    h += 12;
  } else if (period && /(早上|上午|明早|清晨|am)/i.test(period) && h === 12) {
    h = 0;
  }
  return Math.min(23, Math.max(0, h));
}

export function extractNaturalTime(text: string): { iso: string; label: string } | null {
  const now = new Date();

  const relMin = text.match(/(半小时后|30\s*分钟后|(\d{1,2})\s*(?:分钟后|mins?\b|minutes?\b))/i);
  if (relMin) {
    const mins = relMin[2] ? Math.min(240, Math.max(5, Number(relMin[2]))) : 30;
    const d = new Date(now.getTime() + mins * 60 * 1000);
    d.setSeconds(0, 0);
    return { iso: d.toISOString(), label: formatRemindLabel(d.toISOString()) };
  }

  const relHour = text.match(/(?:(\d{1,2})|两|一|二|三|四)\s*(?:个?小时后|hours?\b|h后)/i);
  if (relHour) {
    const cnMap: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4 };
    const rawNum = relHour[1] ? Number(relHour[1]) : cnMap[relHour[0][0]] ?? 2;
    const hrs = Math.min(48, Math.max(1, rawNum));
    const d = new Date(now.getTime() + hrs * 60 * 60 * 1000);
    d.setSeconds(0, 0);
    return { iso: d.toISOString(), label: formatRemindLabel(d.toISOString()) };
  }

  // Day + explicit clock time: e.g. 明天下午3点半 / 今天18:30 / 周四下午3点 / tomorrow 10am
  const dayClock = text.match(
    /(今天|今晚|明天|明早|后天|下?周[一二三四五六日天]|tomorrow|today)\s*(早上|上午|中午|下午|傍晚|晚上|晚)?\s*(\d{1,2})(?:[:：点时](\d{1,2}|半)?)?\s*(am|pm)?/i
  );
  if (dayClock && dayClock[3]) {
    const dayToken = dayClock[1].toLowerCase();
    const period = dayClock[2] || dayClock[5];
    const hour = parseChineseHour(period, Number(dayClock[3]));
    const minute =
      dayClock[4] === '半' ? 30 : dayClock[4] ? Math.min(59, Number(dayClock[4])) : 0;

    const d = new Date(now);
    d.setSeconds(0, 0);

    if (dayToken === '明天' || dayToken === '明早' || dayToken === 'tomorrow') {
      d.setDate(d.getDate() + 1);
    } else if (dayToken === '后天') {
      d.setDate(d.getDate() + 2);
    } else if (/周[一二三四五六日天]/.test(dayToken)) {
      const wdMap: Record<string, number> = {
        日: 0,
        天: 0,
        一: 1,
        二: 2,
        三: 3,
        四: 4,
        五: 5,
        六: 6,
      };
      const targetWd = wdMap[dayToken[dayToken.length - 1]];
      let delta = (targetWd - d.getDay() + 7) % 7;
      if (dayToken.startsWith('下') || delta === 0) delta += 7;
      d.setDate(d.getDate() + delta);
    }
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= now.getTime() && (dayToken === '今天' || dayToken === 'today')) {
      d.setDate(d.getDate() + 1);
    }
    return { iso: d.toISOString(), label: formatRemindLabel(d.toISOString()) };
  }

  // Standalone weekday without hour: 周四 / 下周一
  const weekdayOnly = text.match(/(下?周[一二三四五六日天])\s*(上午|下午|晚上)?/);
  if (weekdayOnly) {
    const token = weekdayOnly[1];
    const period = weekdayOnly[2];
    const wdMap: Record<string, number> = {
      日: 0,
      天: 0,
      一: 1,
      二: 2,
      三: 3,
      四: 4,
      五: 5,
      六: 6,
    };
    const d = new Date(now);
    const targetWd = wdMap[token[token.length - 1]];
    let delta = (targetWd - d.getDay() + 7) % 7;
    if (token.startsWith('下') || delta === 0) delta += 7;
    d.setDate(d.getDate() + delta);
    const h = period === '下午' ? 14 : period === '晚上' ? 19 : 9;
    d.setHours(h, 0, 0, 0);
    return { iso: d.toISOString(), label: formatRemindLabel(d.toISOString()) };
  }

  // Standalone clock today: 下午3点 / 18:00
  const clockOnly = text.match(/(上午|中午|下午|傍晚|晚上)\s*(\d{1,2})\s*(?:[:：点时](\d{1,2}|半)?)?/);
  if (clockOnly) {
    const hour = parseChineseHour(clockOnly[1], Number(clockOnly[2]));
    const minute =
      clockOnly[3] === '半' ? 30 : clockOnly[3] ? Math.min(59, Number(clockOnly[3])) : 0;
    const d = new Date(now);
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() <= now.getTime()) {
      d.setDate(d.getDate() + 1);
    }
    return { iso: d.toISOString(), label: formatRemindLabel(d.toISOString()) };
  }

  if (/(今晚|今天傍晚|下班前|tonight)/i.test(text)) {
    const iso = buildPresetRemindAt('tonight');
    return { iso, label: formatRemindLabel(iso) };
  }

  if (/(明天下午)/.test(text)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(14, 0, 0, 0);
    return { iso: d.toISOString(), label: formatRemindLabel(d.toISOString()) };
  }

  if (/(明早|明天上午|明天|tomorrow)/i.test(text)) {
    const iso = buildPresetRemindAt('tomorrow9');
    return { iso, label: formatRemindLabel(iso) };
  }

  if (/(后天)/.test(text)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 2);
    d.setHours(9, 0, 0, 0);
    return { iso: d.toISOString(), label: formatRemindLabel(d.toISOString()) };
  }

  return null;
}

function extractNaturalPerson(text: string): { person: string; stripped: string } {
  const atMatch = text.match(/@([\u4e00-\u9fa5A-Za-z0-9_-]{1,20})/);
  if (atMatch) {
    return {
      person: atMatch[1],
      stripped: text.replace(atMatch[0], ' ').replace(/\s+/g, ' ').trim(),
    };
  }

  // Title-honorific speaker: 张总 / 王经理 / 李姐 / 财务同事 (strip any leading action verb)
  const honorific = text.match(
    /(?:^|[\s，,、:：]|找|问|催|等|给|跟|让|叫|回复|联系|同步给|发给)([\u4e00-\u9fa5](?:总|经理|老板|老师|医生|师傅|姐|哥)|[\u4e00-\u9fa5]{2}(?:同事|同学))/
  );
  if (honorific && !PERSON_STOPWORDS.has(honorific[1])) {
    return { person: honorific[1], stripped: text };
  }

  // Action + person: 找小李 / 等王明回复 / 发给陈琳 / 问一下财务
  const verbPerson = text.match(
    /(?:找|问|催|等|发给|回复|联系|同步给|交给|跟)\s*(?:一下)?\s*(小[\u4e00-\u9fa5]|老[\u4e00-\u9fa5]|财务|人事|法务|行政|客服|物业|[\u4e00-\u9fa5]{2,3})(?=(?:回复|确认|发|给|聊|说|看|要|对接|处理|沟通|审批|打|那边|的|，|,|\s|$))/
  );
  if (verbPerson && !PERSON_STOPWORDS.has(verbPerson[1])) {
    return { person: verbPerson[1], stripped: text };
  }

  // English: with Alex / from Sarah / ping David
  const enPerson = text.match(
    /\b(?:with|from|ping|ask|call|email|reply to|waiting on)\s+([A-Z][a-z]{1,18})\b/
  );
  if (enPerson) {
    return { person: enPerson[1], stripped: text };
  }

  return { person: '', stripped: text };
}

function extractSource(text: string): string {
  for (const entry of SOURCE_PATTERNS) {
    if (entry.pattern.test(text)) return entry.label;
  }
  return '';
}

function extractInlineSteps(text: string): { steps: string; remaining: string } {
  // Explicit "步骤：A、B、C" or "steps: A, B, C"
  const explicit = text.match(/(?:步骤|拆解|steps?)[:：\s]+([^\n]+)$/i);
  if (explicit) {
    const parts = explicit[1]
      .split(/[、,，;；/]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    if (parts.length >= 2) {
      const steps = serializeSteps(
        parts.map((p, idx) => ({ id: `ex-${idx}`, text: p, done: false }))
      );
      const remaining = text.slice(0, explicit.index).trim();
      return { steps, remaining: remaining || parts[0] };
    }
  }

  // Numbered steps inside one message: "1. xxx 2. yyy"
  const numberedMatches = text.match(/(?:^|\s)\d+[.、)）]\s*[^\d\n][^]*?(?=(?:\s\d+[.、)）])|$)/g);
  if (numberedMatches && numberedMatches.length >= 2) {
    const cleaned = numberedMatches
      .map((m) => m.replace(/^\s*\d+[.、)）]\s*/, '').trim())
      .filter((s) => s.length >= 2);
    if (cleaned.length >= 2) {
      const firstIdx = text.search(/\d+[.、)）]/);
      const heading = firstIdx > 2 ? text.slice(0, firstIdx).trim() : '';
      const steps = serializeSteps(
        cleaned.map((p, idx) => ({ id: `num-${idx}`, text: p, done: false }))
      );
      return { steps, remaining: heading || cleaned[0] };
    }
  }

  return { steps: '', remaining: text };
}

export function parseQuickCapture(
  raw: string,
  defaults: {
    lane?: ItemLane;
    kind?: ItemKind;
    space?: ItemSpace;
    priority?: ItemPriority;
    remindAt?: string;
    manualLane?: boolean;
    manualSpace?: boolean;
    manualPriority?: boolean;
  } = {}
): ParsedCapture {
  const trimmedRaw = raw.trim();
  const lines = trimmedRaw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let text = lines[0] ?? '';
  const extraNote = lines.length > 1 ? lines.slice(1).join('\n') : '';
  const fullContext = trimmedRaw;

  let lane: ItemLane = defaults.lane ?? 'todo';
  let kind: ItemKind = defaults.kind ?? (lane === 'watch' ? 'info' : 'action');
  let space: ItemSpace = defaults.space ?? 'general';
  let priority: ItemPriority = defaults.priority ?? 'normal';
  let remindAt = defaults.remindAt ?? '';
  let remindLabel = remindAt ? formatRemindLabel(remindAt) : '';
  const detectedReasons: string[] = [];

  // Explicit prefixes
  if (/^(留意|注意|备忘|关注|watch|note)[:：\s]+/i.test(text)) {
    lane = 'watch';
    kind = 'info';
    text = text.replace(/^(留意|注意|备忘|关注|watch|note)[:：\s]+/i, '');
    detectedReasons.push('留意');
  } else if (/^(等回复|跟进|等|催|waiting|follow\s*up)[:：\s]+/i.test(text)) {
    lane = 'watch';
    kind = 'waiting';
    text = text.replace(/^(等回复|跟进|等|催|waiting|follow\s*up)[:：\s]+/i, '');
    detectedReasons.push('等回复');
  } else if (/^(此刻|现在|马上做|正在|now|doing)[:：\s]+/i.test(text)) {
    lane = 'now';
    kind = 'action';
    text = text.replace(/^(此刻|现在|马上做|正在|now|doing)[:：\s]+/i, '');
    detectedReasons.push('此刻做');
  } else if (!defaults.manualLane) {
    // Soft natural intent detection
    if (/(等[\u4e00-\u9fa5A-Za-z0-9]{1,8}(?:回复|确认|给|发|通知|审批|结果)|等对方|等回复|催一下|跟进一下|waiting\s+(?:on|for))/i.test(fullContext)) {
      lane = 'watch';
      kind = 'waiting';
      detectedReasons.push('等回复');
    } else if (/(留意一下|注意一下|盯一下|别忘了看|重点关注|先记着|keep an eye)/i.test(fullContext)) {
      lane = 'watch';
      kind = 'info';
      detectedReasons.push('留意');
    } else if (/^(正在|手头正在|立刻处理|马上处理)/.test(text)) {
      lane = 'now';
      kind = 'action';
      detectedReasons.push('此刻做');
    }
  }

  // Urgency detection
  if (
    /^(急|紧急|马上|立刻|urgent|asap)[!！:：\s]+/i.test(text) ||
    /[!！]{1,2}$/.test(text) ||
    (!defaults.manualPriority && /(紧急|火速|立刻|马上要|尽快|千万别忘|\basap\b|\burgent\b)/i.test(fullContext))
  ) {
    priority = 'urgent';
    text = text
      .replace(/^(急|紧急|马上|立刻|urgent|asap)[!！:：\s]+/i, '')
      .replace(/[!！]+$/, '')
      .trim();
    detectedReasons.push('急');
  }

  // Person extraction (works with @ or natural phrasing)
  const personRes = extractNaturalPerson(text);
  const person = (personRes.person || extractNaturalPerson(fullContext).person).slice(0, 60);
  text = personRes.stripped;

  // Source extraction
  const source = extractSource(fullContext).slice(0, 40);

  // Space extraction (explicit #tag or smart domain inference)
  if (/#工作|#work\b/i.test(text)) {
    space = 'work';
    text = text.replace(/#工作|#work\b/gi, '').replace(/\s+/g, ' ').trim();
  } else if (/#生活|#life\b/i.test(text)) {
    space = 'life';
    text = text.replace(/#生活|#life\b/gi, '').replace(/\s+/g, ' ').trim();
  } else if (!defaults.manualSpace && space === 'general') {
    if (WORK_KEYWORDS.test(fullContext)) {
      space = 'work';
    } else if (LIFE_KEYWORDS.test(fullContext)) {
      space = 'life';
    }
  }

  // Natural time extraction
  if (!remindAt) {
    const timeRes = extractNaturalTime(fullContext);
    if (timeRes) {
      remindAt = timeRes.iso;
      remindLabel = timeRes.label;
    }
  }

  // Inline steps extraction
  const stepRes = extractInlineSteps(fullContext);
  const steps = stepRes.steps;
  if (steps && lines.length === 1) {
    text = stepRes.remaining;
  }

  const finalTitle = (text || lines[0] || trimmedRaw).slice(0, 200);
  return {
    title: finalTitle,
    note: extraNote.slice(0, 2000),
    lane,
    kind,
    space,
    priority,
    person,
    source,
    remindAt,
    remindLabel,
    steps,
    detectedReasons,
  };
}

/**
 * Detects when a user dumps multiple distinct tasks/notes in one breath or pastes multi-line chat messages.
 * Returns an array of parsed items only when >= 2 clean standalone items are detected.
 */
export function detectMultiItems(
  raw: string,
  defaultSpace: ItemSpace = 'general'
): ParsedCapture[] {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length < 8) return [];

  // 1) Multi-line split
  const rawLines = trimmed
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•·\d]+[.、)）\s]*/, '').trim())
    .filter((l) => l.length >= 3);

  let segments: string[] = [];
  if (rawLines.length >= 2 && rawLines.length <= 12) {
    segments = rawLines;
  } else {
    // 2) Single-paragraph natural Chinese clause split on ； / ; / 还有 / 另外 / 顺便
    const clauseSplit = trimmed
      .split(/(?:[;；]+|[，,]\s*(?:还有|另外|顺便|以及|再就是|对了)\s*)/)
      .map((s) => s.replace(/^(?:还有|另外|顺便|对了)[，,\s]*/, '').trim())
      .filter((s) => s.length >= 4);
    if (clauseSplit.length >= 2 && clauseSplit.length <= 8) {
      segments = clauseSplit;
    }
  }

  if (segments.length < 2) return [];

  return segments.map((seg) =>
    parseQuickCapture(seg, {
      space: defaultSpace,
    })
  );
}

/**
 * Applies a one-sentence freeform AI command to an existing item without touching any dropdowns.
 * Example: "改成明早10点提醒 等张总回复 急" or "加步骤：核对报价、发邮件"
 */
export function applyNaturalCommand(
  item: CaptureItem,
  rawCommand: string
): SmartCommandPatch | null {
  const cmd = rawCommand.trim();
  if (!cmd) return null;

  const patch: Partial<Omit<CaptureItem, 'id' | 'ownerId' | 'createdAt'>> = {};
  const summary: string[] = [];

  // 1. Add steps command
  const addStepMatch = cmd.match(/^(?:加步骤|拆解|拆步骤|步骤|add\s*steps?)[:：\s]+(.+)$/i);
  if (addStepMatch) {
    const newParts = addStepMatch[1]
      .split(/[、,，;；\n/]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (newParts.length > 0) {
      const existing = parseSteps(item.steps);
      const merged: StepEntry[] = [
        ...existing,
        ...newParts.map((t, i) => ({ id: `cmd-${Date.now()}-${i}`, text: t, done: false })),
      ];
      patch.steps = serializeSteps(merged);
      summary.push(`新增 ${newParts.length} 个步骤`);
      return { patch, summary };
    }
  }

  // 2. Lane/status intents
  if (/(标记完成|已完成|做完了|搞定了|mark done|complete)/i.test(cmd)) {
    patch.lane = 'done';
    patch.previousLane = item.lane === 'done' ? 'todo' : item.lane;
    patch.completedAt = new Date().toISOString();
    patch.interrupted = false;
    patch.interruptedAt = '';
    summary.push('标记已完成');
  } else if (/(此刻做|放到手头|开始做|现在做|focus|move to now)/i.test(cmd)) {
    patch.lane = 'now';
    patch.interrupted = false;
    patch.interruptedAt = '';
    patch.completedAt = '';
    summary.push('移至此刻在做');
  } else if (/(等[\u4e00-\u9fa5A-Za-z0-9]{0,8}(?:回复|确认|发|给|审批)|等人|催|跟进|waiting)/i.test(cmd)) {
    patch.lane = 'watch';
    patch.kind = 'waiting';
    patch.completedAt = '';
    summary.push('设为等回复');
  } else if (/(留意|注意|关注|挂起来|watch)/i.test(cmd)) {
    patch.lane = 'watch';
    patch.kind = 'info';
    patch.completedAt = '';
    summary.push('移至留意');
  } else if (/(放回待做|转待做|移回待做|todo)/i.test(cmd)) {
    patch.lane = 'todo';
    patch.kind = 'action';
    patch.completedAt = '';
    summary.push('移至待做');
  }

  // 3. Priority
  if (/(不急|降级|取消紧急|普通|normal|low)/i.test(cmd)) {
    patch.priority = 'normal';
    summary.push('取消紧急');
  } else if (
    /(紧急|很急|标急|加急|马上|立刻|urgent|asap|[!！]$)/i.test(cmd) ||
    /(?:^|[\s，,])急(?=$|[\s，,])/.test(cmd)
  ) {
    patch.priority = 'urgent';
    summary.push('标为紧急');
  }

  // 4. Space
  if (/(工作|#work\b|\bwork\b)/i.test(cmd)) {
    patch.space = 'work';
    summary.push('归类工作');
  } else if (/(生活|#life\b|\blife\b)/i.test(cmd)) {
    patch.space = 'life';
    summary.push('归类生活');
  }

  // 5. Clear or set reminder
  if (/(取消提醒|清除提醒|不用提醒|clear reminder)/i.test(cmd)) {
    patch.remindAt = '';
    summary.push('清除提醒');
  } else {
    const timeRes = extractNaturalTime(cmd);
    if (timeRes) {
      patch.remindAt = timeRes.iso;
      summary.push(`提醒：${timeRes.label}`);
    }
  }

  // 6. Person & Source
  const personRes = extractNaturalPerson(cmd);
  if (personRes.person) {
    patch.person = personRes.person;
    summary.push(`@${personRes.person}`);
  }
  const source = extractSource(cmd);
  if (source) {
    patch.source = source;
    summary.push(`来源：${source}`);
  }

  // 7. Fallback: if nothing structured matched, append as a timestamped note update!
  if (summary.length === 0) {
    const stamp = formatClockTime(new Date().toISOString());
    const nextNote = item.note
      ? `${item.note}\n[${stamp}] ${cmd}`
      : `[${stamp}] ${cmd}`;
    patch.note = nextNote.slice(0, 2000);
    summary.push('已追加到备注');
  }

  return { patch, summary };
}

/**
 * Scans an item's freeform title + note and extracts any missing metadata or steps cleanly.
 */
export function smartExtractFromItem(item: CaptureItem): SmartCommandPatch | null {
  const combined = `${item.title}\n${item.note}`.trim();
  if (!combined) return null;

  const parsed = parseQuickCapture(combined, {
    lane: item.lane,
    kind: item.kind,
    space: item.space,
    priority: item.priority,
    remindAt: item.remindAt,
    manualLane: true,
    manualSpace: item.space !== 'general',
    manualPriority: item.priority === 'urgent',
  });

  const patch: Partial<Omit<CaptureItem, 'id' | 'ownerId' | 'createdAt'>> = {};
  const summary: string[] = [];

  if (!item.person && parsed.person) {
    patch.person = parsed.person;
    summary.push(`识别相关人 @${parsed.person}`);
  }
  if (!item.source && parsed.source) {
    patch.source = parsed.source;
    summary.push(`识别来源 ${parsed.source}`);
  }
  if (item.space === 'general' && parsed.space !== 'general') {
    patch.space = parsed.space;
    summary.push(`归类为${parsed.space === 'work' ? '工作' : '生活'}`);
  }
  if (!item.remindAt && parsed.remindAt) {
    patch.remindAt = parsed.remindAt;
    summary.push(`设提醒 ${parsed.remindLabel}`);
  }
  if (item.priority !== 'urgent' && parsed.priority === 'urgent') {
    patch.priority = 'urgent';
    summary.push('标为紧急');
  }

  // Extract bullet/numbered lines from note into steps if steps is empty
  if (!item.steps && item.note) {
    const noteLines = item.note
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^([-*•·]|\d+[.、)）])\s*/.test(l))
      .map((l) => l.replace(/^([-*•·]|\d+[.、)）])\s*/, '').trim())
      .filter((l) => l.length >= 2);
    if (noteLines.length >= 2) {
      patch.steps = serializeSteps(
        noteLines.map((t, i) => ({ id: `auto-${i}`, text: t, done: false }))
      );
      summary.push(`提取 ${noteLines.length} 个子步骤`);
    }
  }

  if (summary.length === 0) return null;
  return { patch, summary };
}

export function parseSteps(stepsRaw: string): StepEntry[] {
  if (!stepsRaw.trim()) return [];
  return stepsRaw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const done = /^\[x\]\s*/i.test(line);
      const text = line.replace(/^\[[ xX]?\]\s*/, '').trim();
      return {
        id: `step-${index}-${text.slice(0, 12)}`,
        text,
        done,
      };
    })
    .filter((s) => s.text.length > 0);
}

export function serializeSteps(entries: StepEntry[]): string {
  const lines = entries
    .map((e) => `${e.done ? '[x]' : '[ ]'} ${e.text.replace(/\n+/g, ' ').trim()}`)
    .filter((l) => l.length > 4);
  return lines.join('\n').slice(0, 1500);
}

export function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffMs = Date.now() - ts;
  if (diffMs < 60_000) return '刚刚';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days === 1) return '昨天';
  if (days < 7) return `${days} 天前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatClockTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function isOverdue(remindAt: string): boolean {
  if (!remindAt) return false;
  const ts = Date.parse(remindAt);
  return !Number.isNaN(ts) && ts <= Date.now();
}

export function isStaleWatch(item: CaptureItem): boolean {
  if (item.lane !== 'watch') return false;
  if (item.remindAt) return isOverdue(item.remindAt);
  const updated = Date.parse(item.updatedAt || item.createdAt);
  if (Number.isNaN(updated)) return false;
  return Date.now() - updated > 24 * 60 * 60 * 1000;
}

export function formatRemindLabel(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    d.getFullYear() === tomorrow.getFullYear() &&
    d.getMonth() === tomorrow.getMonth() &&
    d.getDate() === tomorrow.getDate();

  const hhmm = formatClockTime(iso);
  if (sameDay) return `今天 ${hhmm}`;
  if (isTomorrow) return `明天 ${hhmm}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${hhmm}`;
}

export function toDateTimeLocalValue(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export function isSameLocalDay(iso: string, refDate: Date = new Date()): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === refDate.getFullYear() &&
    d.getMonth() === refDate.getMonth() &&
    d.getDate() === refDate.getDate()
  );
}

export function isYesterdayLocalDay(iso: string): boolean {
  const y = new Date();
  y.setDate(y.getDate() - 1);
  return isSameLocalDay(iso, y);
}

const PRIORITY_WEIGHT: Record<ItemPriority, number> = {
  urgent: 0,
  normal: 1,
  low: 2,
};

export function sortActiveItems(items: CaptureItem[]): CaptureItem[] {
  return [...items].sort((a, b) => {
    if (a.interrupted !== b.interrupted) return a.interrupted ? -1 : 1;
    const aDue = isOverdue(a.remindAt) || isStaleWatch(a);
    const bDue = isOverdue(b.remindAt) || isStaleWatch(b);
    if (aDue !== bDue) return aDue ? -1 : 1;
    if (PRIORITY_WEIGHT[a.priority] !== PRIORITY_WEIGHT[b.priority]) {
      return PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
    }
    return Date.parse(b.updatedAt || b.createdAt) - Date.parse(a.updatedAt || a.createdAt);
  });
}

export function sortDoneItems(items: CaptureItem[]): CaptureItem[] {
  return [...items].sort((a, b) => {
    const aTs = Date.parse(a.completedAt || a.updatedAt);
    const bTs = Date.parse(b.completedAt || b.updatedAt);
    return bTs - aTs;
  });
}

export function buildDailySummary(items: CaptureItem[]): string {
  const today = new Date();
  const dateStr = `${today.getFullYear()}年${today.getMonth() + 1}月${today.getDate()}日`;

  const doneToday = sortDoneItems(
    items.filter((i) => i.lane === 'done' && isSameLocalDay(i.completedAt || i.updatedAt))
  );
  const nowItems = sortActiveItems(items.filter((i) => i.lane === 'now'));
  const todoItems = sortActiveItems(items.filter((i) => i.lane === 'todo'));
  const watchItems = sortActiveItems(items.filter((i) => i.lane === 'watch'));

  const fmtLine = (i: CaptureItem) => {
    const tags: string[] = [];
    if (i.space === 'work') tags.push('工作');
    if (i.space === 'life') tags.push('生活');
    if (i.person) tags.push(`@${i.person}`);
    if (i.priority === 'urgent' && i.lane !== 'done') tags.push('急');
    const suffix = tags.length ? `（${tags.join(' · ')}）` : '';
    return `- ${i.title}${suffix}`;
  };

  const sections: string[] = [`【今日事项小结 · ${dateStr}】`];

  sections.push(
    `\n✅ 今日已完成（${doneToday.length}）`,
    doneToday.length ? doneToday.map(fmtLine).join('\n') : '- 暂无'
  );

  if (nowItems.length) {
    sections.push(`\n🎯 此刻进行中（${nowItems.length}）`, nowItems.map(fmtLine).join('\n'));
  }

  sections.push(
    `\n📌 仍待处理（${todoItems.length}）`,
    todoItems.length ? todoItems.map(fmtLine).join('\n') : '- 已清空'
  );

  if (watchItems.length) {
    sections.push(`\n👀 留意 / 等回复（${watchItems.length}）`, watchItems.map(fmtLine).join('\n'));
  }

  return sections.join('\n');
}
