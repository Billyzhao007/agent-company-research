import type {
  InterventionMode,
  Message,
  UserInterventionType,
} from '../store';

export interface InterventionSignal {
  type: UserInterventionType;
  title: string;
  prompt: string;
  options: string[];
  timeoutSeconds?: number;
  round: number;
}

interface BuildSignalInput {
  mode: InterventionMode;
  round: number;
  checkpointInterval: number;
  latestReply: string;
  recentMessages: Message[];
  copilotTimeout: number;
}

const CRITICAL_KEYWORDS = /(权衡|trade-?off|二选一|架构选择|关键决策|方案选择|是否|确认需求|方向冲突|风险较高)/i;
const USER_MENTION_PATTERN = /@用户|@我/i;

function normalizeDecisionOption(raw: string) {
  return (raw || '')
    .replace(/^[\-\d\.\)\s]+/, '')
    .replace(/^方案[AaBb]\s*[:：-]?\s*/i, '')
    .trim();
}

export function buildCriticalOptionsFromReply(latestReply: string) {
  const text = latestReply || '';
  const optionA = text.match(/方案A\s*[:：]\s*([^\n。；;]+)/i)?.[1];
  const optionB = text.match(/方案B\s*[:：]\s*([^\n。；;]+)/i)?.[1];
  if (optionA && optionB) {
    return [
      `优先：${normalizeDecisionOption(optionA)}`,
      `优先：${normalizeDecisionOption(optionB)}`,
      '先补充对比证据后再决策',
    ];
  }

  const candidateLines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /(方案|选项|路径|方向)/.test(line))
    .slice(0, 2)
    .map((line) => normalizeDecisionOption(line));
  if (candidateLines.length >= 2) {
    return [
      `优先：${candidateLines[0]}`,
      `优先：${candidateLines[1]}`,
      '先补充对比证据后再决策',
    ];
  }

  return [
    '优先更快交付的稳妥方案',
    '优先长期扩展的进取方案',
    '先补充对比证据后再决策',
  ];
}

export function createInterventionSignal(input: BuildSignalInput): InterventionSignal | null {
  const {
    mode,
    round,
    checkpointInterval,
    latestReply,
    recentMessages,
    copilotTimeout,
  } = input;

  if (mode === 'autonomous') return null;

  if (mode === 'ondemand') {
    if (USER_MENTION_PATTERN.test(latestReply)) {
      return {
        type: 'agent-request',
        title: '代理请求你的确认',
        prompt: '代理已主动请求用户反馈。你可以给出确认、补充约束，或让其继续执行。',
        options: ['继续当前方向', '调整方案后继续', '先总结再继续'],
        round,
      };
    }
    return null;
  }

  if (mode === 'periodic' && round > 0 && round % Math.max(1, checkpointInterval) === 0) {
    return {
      type: 'periodic-checkpoint',
      title: `阶段检查点（第 ${round} 轮）`,
      prompt: '系统建议在此节点进行用户审阅。请确认方向，或给出补充要求。',
      options: ['方向正确，继续推进', '补充约束后继续', '请先总结阶段产出'],
      round,
    };
  }

  if (mode === 'critical' && shouldTriggerCriticalGate(latestReply, recentMessages)) {
    return {
      type: 'critical-decision',
      title: '检测到关键决策点',
      prompt: '对话出现关键选择或潜在分歧。请给出偏好，以降低后续返工风险。',
      options: buildCriticalOptionsFromReply(latestReply),
      round,
    };
  }

  if (mode === 'copilot') {
    return {
      type: 'copilot-prompt',
      title: '协作副驾建议',
      prompt: '你可以快速选择一种协作指令，系统会按你的选择继续推进。',
      options: ['继续当前节奏', '增加风险评估', '强调可执行计划'],
      timeoutSeconds: Math.max(5, copilotTimeout),
      round,
    };
  }

  return null;
}

export function shouldTriggerCriticalGate(latestReply: string, recentMessages: Message[]) {
  if (CRITICAL_KEYWORDS.test(latestReply)) return true;
  const window = recentMessages.slice(-4).map((msg) => msg.text).join('\n');
  return CRITICAL_KEYWORDS.test(window);
}

export function deriveDefaultInterventionPrompt(type: UserInterventionType) {
  switch (type) {
    case 'periodic-checkpoint':
      return '阶段检查点反馈';
    case 'critical-decision':
      return '关键决策确认';
    case 'copilot-prompt':
      return '副驾快速指令';
    case 'agent-request':
      return '代理主动请求确认';
    default:
      return '用户手动介入';
  }
}
