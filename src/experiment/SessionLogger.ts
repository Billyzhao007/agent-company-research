import { calculateProcessMetrics, mergeAutoMetrics } from '../benchmark/metrics';
import { buildUnifiedScoreReport, type UnifiedScoreReport } from '../benchmark/unifiedScoring';
import type {
  AutoMetrics,
  InterventionMode,
  Message,
  SessionExperimentSnapshot,
  SessionLog,
  UserIntervention,
  UserScore,
} from '../store';

export class SessionLogger {
  private readonly sessionId: string;
  private readonly taskId: string;
  private readonly interventionMode: InterventionMode;
  private readonly startTime: number;
  private readonly experimentSnapshot?: SessionExperimentSnapshot;

  constructor(params: {
    sessionId: string;
    taskId: string;
    interventionMode: InterventionMode;
    experimentSnapshot?: SessionExperimentSnapshot;
  }) {
    this.sessionId = params.sessionId;
    this.taskId = params.taskId;
    this.interventionMode = params.interventionMode;
    this.startTime = Date.now();
    this.experimentSnapshot = params.experimentSnapshot;
  }

  buildLog(params: {
    messages: Message[];
    interventions: UserIntervention[];
    finalOutput: string;
    userScores: UserScore[];
    judgeScores?: Partial<Pick<AutoMetrics, 'completeness' | 'correctness' | 'coherence' | 'actionability' | 'creativity'>>;
    unifiedReport?: UnifiedScoreReport;
  }): SessionLog {
    const endTime = Date.now();
    const processMetrics = calculateProcessMetrics(
      params.messages,
      params.interventions,
      this.startTime,
      endTime
    );
    const autoMetrics = mergeAutoMetrics(processMetrics, params.judgeScores);
    if (params.unifiedReport) {
      autoMetrics.unifiedScore = {
        rubricWeightedOverall: params.unifiedReport.rubricWeightedOverall,
        judgeMean: params.unifiedReport.judgeMean,
        blendedOverall: params.unifiedReport.blendedOverall,
      };
    } else if (this.experimentSnapshot?.task.category && this.experimentSnapshot.task.evaluationRubric.length) {
      const report = buildUnifiedScoreReport(
        params.judgeScores || {},
        this.experimentSnapshot.task.evaluationRubric,
        this.experimentSnapshot.task.category
      );
      autoMetrics.unifiedScore = {
        rubricWeightedOverall: report.rubricWeightedOverall,
        judgeMean: report.judgeMean,
        blendedOverall: report.blendedOverall,
      };
    }

    return {
      sessionId: this.sessionId,
      taskId: this.taskId,
      interventionMode: this.interventionMode,
      startTime: this.startTime,
      endTime,
      messages: params.messages,
      userInterventions: params.interventions,
      autoMetrics,
      userScores: params.userScores,
      finalOutput: params.finalOutput,
      experimentSnapshot: this.experimentSnapshot,
    };
  }
}
