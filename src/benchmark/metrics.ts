import type { AutoMetrics, Message, UserIntervention } from '../store';

const WORD_TOKEN_RATIO = 1.2;
const CN_CHAR_TOKEN_RATIO = 1.0;

function estimateTokens(text: string) {
  if (!text.trim()) return 0;
  const cnChars = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const latinWords = text
    .replace(/[\u4e00-\u9fff]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.round(cnChars * CN_CHAR_TOKEN_RATIO + latinWords * WORD_TOKEN_RATIO);
}

export function calculateProcessMetrics(
  messages: Message[],
  interventions: UserIntervention[],
  startedAt: number,
  endedAt: number
): Pick<
  AutoMetrics,
  'totalRounds' | 'totalTokens' | 'timeToCompletion' | 'agentUtilization' | 'userInterventionCount' | 'userInterventionRounds'
> {
  const agentMessages = messages.filter((m) => m.senderId !== 'user' && m.senderId !== 'system');
  const totalRounds = agentMessages.length;
  const totalTokens = messages.reduce((sum, msg) => sum + estimateTokens(msg.text), 0);
  const agentUtilization = agentMessages.reduce<Record<string, number>>((acc, msg) => {
    acc[msg.senderId] = (acc[msg.senderId] || 0) + 1;
    return acc;
  }, {});

  return {
    totalRounds,
    totalTokens,
    timeToCompletion: Math.max(0, endedAt - startedAt),
    agentUtilization,
    userInterventionCount: interventions.length,
    userInterventionRounds: interventions.map((item) => item.round),
  };
}

export function mergeAutoMetrics(
  processMetrics: ReturnType<typeof calculateProcessMetrics>,
  judgeScores?: Partial<Pick<AutoMetrics, 'completeness' | 'correctness' | 'coherence' | 'actionability' | 'creativity'>>
): AutoMetrics {
  return {
    ...processMetrics,
    completeness: clampScore(judgeScores?.completeness ?? 3),
    correctness: clampScore(judgeScores?.correctness ?? 3),
    coherence: clampScore(judgeScores?.coherence ?? 3),
    actionability: clampScore(judgeScores?.actionability ?? 3),
    creativity: clampScore(judgeScores?.creativity ?? 3),
  };
}

function clampScore(value: number) {
  return Math.max(1, Math.min(5, Math.round(value)));
}
