/**
 * 融合 LLM judge 五维评分与 rubric 四维加权评分。
 *
 * 映射关系（见 docs/scoring-mapping.md）：
 * - judge.completeness  ↔ rubric「完整性」
 * - judge.correctness   ↔ rubric「正确性」/「问题定位」/「可行性」
 * - judge.coherence     ↔ rubric「协同一致性」
 * - judge.actionability ↔ rubric「可执行性」/「方案质量」
 * - judge.creativity    ↔ rubric「创新性」（creative-planning）或次要维度
 */

import type { AutoMetrics, BenchmarkCategory, RubricItem, UserScore } from '../store';

export interface JudgeScores {
  completeness: number;
  correctness: number;
  coherence: number;
  actionability: number;
  creativity: number;
}

export interface RubricDimensionScore {
  dimension: string;
  weight: number;
  judgeSource: keyof JudgeScores;
  score: number;
  weighted: number;
}

export interface UnifiedScoreReport {
  judge: JudgeScores;
  rubricDimensions: RubricDimensionScore[];
  rubricWeightedOverall: number;
  judgeMean: number;
  blendedOverall: number;
  mappingNotes: string[];
}

const JUDGE_TO_RUBRIC: Record<
  BenchmarkCategory,
  Array<{ rubricKeyword: RegExp; judgeKey: keyof JudgeScores; fallback?: keyof JudgeScores }>
> = {
  'software-design': [
    { rubricKeyword: /完整性/, judgeKey: 'completeness' },
    { rubricKeyword: /正确性/, judgeKey: 'correctness' },
    { rubricKeyword: /可执行/, judgeKey: 'actionability' },
    { rubricKeyword: /协同|一致/, judgeKey: 'coherence' },
  ],
  'creative-planning': [
    { rubricKeyword: /完整性/, judgeKey: 'completeness' },
    { rubricKeyword: /可行/, judgeKey: 'actionability', fallback: 'correctness' },
    { rubricKeyword: /创新/, judgeKey: 'creativity' },
    { rubricKeyword: /可执行/, judgeKey: 'actionability' },
  ],
  'problem-solving': [
    { rubricKeyword: /问题定位|定位/, judgeKey: 'correctness' },
    { rubricKeyword: /分析深度|深度/, judgeKey: 'coherence', fallback: 'correctness' },
    { rubricKeyword: /方案质量|质量/, judgeKey: 'actionability' },
    { rubricKeyword: /协同|一致/, judgeKey: 'coherence' },
  ],
};

function clamp1to5(value: number): number {
  return Math.max(1, Math.min(5, Math.round(value)));
}

function resolveJudgeScore(
  judge: JudgeScores,
  key: keyof JudgeScores,
  fallback?: keyof JudgeScores
): number {
  const primary = judge[key];
  if (primary > 0) return clamp1to5(primary);
  if (fallback) return clamp1to5(judge[fallback]);
  return 3;
}

/**
 * 将 LLM judge 五维分数映射到 rubric 各维度，并计算融合 overall。
 * blendedOverall = 0.5 * rubricWeighted + 0.5 * judgeMean
 */
export function buildUnifiedScoreReport(
  judge: Partial<JudgeScores>,
  rubric: RubricItem[],
  category: BenchmarkCategory
): UnifiedScoreReport {
  const fullJudge: JudgeScores = {
    completeness: clamp1to5(judge.completeness ?? 3),
    correctness: clamp1to5(judge.correctness ?? 3),
    coherence: clamp1to5(judge.coherence ?? 3),
    actionability: clamp1to5(judge.actionability ?? 3),
    creativity: clamp1to5(judge.creativity ?? 3),
  };

  const mapping = JUDGE_TO_RUBRIC[category];
  const notes: string[] = [];
  const rubricDimensions: RubricDimensionScore[] = rubric.map((item) => {
    const rule =
      mapping.find((m) => m.rubricKeyword.test(item.dimension)) ||
      mapping[0];
    const score = resolveJudgeScore(fullJudge, rule.judgeKey, rule.fallback);
    if (!mapping.some((m) => m.rubricKeyword.test(item.dimension))) {
      notes.push(`维度「${item.dimension}」无精确映射，回退至 ${rule.judgeKey}`);
    }
    return {
      dimension: item.dimension,
      weight: item.weight,
      judgeSource: rule.judgeKey,
      score,
      weighted: score * item.weight,
    };
  });

  const weightSum = rubricDimensions.reduce((s, d) => s + d.weight, 0) || 1;
  const rubricWeightedOverall =
    rubricDimensions.reduce((s, d) => s + d.weighted, 0) / weightSum;

  const judgeValues = Object.values(fullJudge);
  const judgeMean = judgeValues.reduce((a, b) => a + b, 0) / judgeValues.length;
  const blendedOverall = 0.5 * rubricWeightedOverall + 0.5 * judgeMean;

  return {
    judge: fullJudge,
    rubricDimensions,
    rubricWeightedOverall,
    judgeMean,
    blendedOverall,
    mappingNotes: notes,
  };
}

export function enrichAutoMetricsWithUnified(
  autoMetrics: AutoMetrics,
  report: UnifiedScoreReport
): AutoMetrics & { unifiedScore: UnifiedScoreReport } {
  return {
    ...autoMetrics,
    unifiedScore: report,
  };
}

export function summarizeUserVsAuto(userScore: UserScore, report: UnifiedScoreReport) {
  return {
    userOverall: userScore.overallSatisfaction,
    autoBlended: report.blendedOverall,
    delta: userScore.overallSatisfaction - report.blendedOverall,
  };
}
