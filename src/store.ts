import { create } from 'zustand';
import { rescheduleTasksWithCPM as computeCPMSchedule } from './scheduling/cpmScheduler';
import { persistEvaluationMeta, saveSessionLog } from './experiment/sessionPersistence';

export type AgentStatus = 'idle' | 'working' | 'waiting';

export interface AgentPalette {
  formality: number; // 0 informal, 100 formal
  sentiment: number; // 0 skeptical, 100 positive
  complexity: number; // 0 complex, 100 simple
}

export interface AgentPaletteSpec {
  formality: { left: string; right: string };
  sentiment: { left: string; right: string };
  complexity: { left: string; right: string };
}

export interface Agent {
  id: string;
  name: string;
  role: string;
  status: AgentStatus;
  preferences: string;
  palette: AgentPalette;
  paletteSpec: AgentPaletteSpec;
}

export type TaskStatus = 'todo' | 'in-progress' | 'done';

export interface Task {
  id: string;
  title: string;
  agentId: string | null;
  startDate: Date;
  endDate: Date;
  status: TaskStatus;
  dependencies: string[]; // array of task IDs
  progress: number; // 0-100
}

export interface Message {
  id: string;
  senderId: string; // 'user' or agent id
  text: string;
  timestamp: Date;
  type: 'text' | 'system' | 'action';
  replyToId?: string;
  meta?: {
    round?: number;
    tokens?: number;
    interventionType?: UserInterventionType;
  };
}

export type InterventionMode = 'autonomous' | 'periodic' | 'critical' | 'ondemand' | 'copilot';
export type BenchmarkCategory = 'software-design' | 'creative-planning' | 'problem-solving';
export type UserInterventionType =
  | 'periodic-checkpoint'
  | 'critical-decision'
  | 'copilot-prompt'
  | 'manual'
  | 'agent-request';

export interface RubricItem {
  dimension: string;
  weight: number; // 0-1
  description: string;
  scoringGuide: { 1: string; 3: string; 5: string };
}

export interface BenchmarkTask {
  id: string;
  version: number;
  category: BenchmarkCategory;
  title: string;
  description: string;
  expectedDeliverables: string[];
  evaluationRubric: RubricItem[];
  difficulty: 'easy' | 'medium' | 'hard';
  recommendedAgents: Array<{
    name: string;
    role: string;
    preferences: string;
  }>;
  maxRounds: number;
}

export interface ExperimentConfig {
  interventionMode: InterventionMode;
  checkpointInterval: number; // used by periodic mode
  copilotTimeout: number; // seconds
  taskId: string;
  sessionId: string;
}

export interface UserIntervention {
  id: string;
  type: UserInterventionType;
  round: number;
  prompt: string;
  response: string;
  timestamp: number;
}

export interface AutoMetrics {
  totalRounds: number;
  totalTokens: number;
  timeToCompletion: number; // ms
  agentUtilization: Record<string, number>;
  userInterventionCount: number;
  userInterventionRounds: number[];
  completeness: number;
  correctness: number;
  coherence: number;
  actionability: number;
  creativity: number;
  unifiedScore?: {
    rubricWeightedOverall: number;
    judgeMean: number;
    blendedOverall: number;
  };
}

export interface UserScore {
  sessionId: string;
  overallSatisfaction: number; // 1-5
  interventionHelpfulness: number; // 1-5
  timingAppropriateness?: number; // 1-5
  desiredInterventionLevel: number; // 1-5
  dimensionScores: Record<string, number>;
  feedback: string;
  createdAt: number;
}

export interface SessionExperimentSnapshot {
  schemaVersion: number;
  capturedAt: number;
  config: ExperimentConfig;
  task: Pick<
    BenchmarkTask,
    | 'id'
    | 'version'
    | 'category'
    | 'title'
    | 'description'
    | 'expectedDeliverables'
    | 'evaluationRubric'
    | 'difficulty'
    | 'maxRounds'
  >;
}

export interface SessionLog {
  sessionId: string;
  taskId: string;
  interventionMode: InterventionMode;
  startTime: number;
  endTime: number;
  messages: Message[];
  userInterventions: UserIntervention[];
  autoMetrics: AutoMetrics;
  userScores: UserScore[];
  finalOutput: string;
  experimentSnapshot?: SessionExperimentSnapshot;
}

export interface EvaluationState {
  experimentConfig: ExperimentConfig | null;
  sessionLogs: SessionLog[];
  userScores: UserScore[];
  autoMetrics: AutoMetrics | null;
}

export interface EvaluationArchive {
  schemaVersion: number;
  exportedAt: number;
  evaluation: EvaluationState;
}

const EVALUATION_SCHEMA_VERSION = 1;

function createEmptyEvaluationState(): EvaluationState {
  return {
    experimentConfig: null,
    sessionLogs: [],
    userScores: [],
    autoMetrics: null,
  };
}

function isInterventionMode(value: unknown): value is InterventionMode {
  return (
    value === 'autonomous' ||
    value === 'periodic' ||
    value === 'critical' ||
    value === 'ondemand' ||
    value === 'copilot'
  );
}

function normalizeMessage(raw: unknown): Message {
  const item = (raw || {}) as Partial<Message>;
  const timestamp = item.timestamp ? new Date(item.timestamp) : new Date();
  return {
    id: item.id || `msg-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    senderId: item.senderId || 'system',
    text: item.text || '',
    timestamp: Number.isNaN(timestamp.getTime()) ? new Date() : timestamp,
    type: item.type === 'action' || item.type === 'text' ? item.type : 'system',
    replyToId: item.replyToId || undefined,
    meta: item.meta,
  };
}

function normalizeAutoMetrics(raw: unknown): AutoMetrics | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<AutoMetrics>;
  return {
    totalRounds: Number(item.totalRounds) || 0,
    totalTokens: Number(item.totalTokens) || 0,
    timeToCompletion: Number(item.timeToCompletion) || 0,
    agentUtilization: item.agentUtilization && typeof item.agentUtilization === 'object' ? item.agentUtilization : {},
    userInterventionCount: Number(item.userInterventionCount) || 0,
    userInterventionRounds: Array.isArray(item.userInterventionRounds)
      ? item.userInterventionRounds.map((round) => Number(round) || 0)
      : [],
    completeness: Number(item.completeness) || 0,
    correctness: Number(item.correctness) || 0,
    coherence: Number(item.coherence) || 0,
    actionability: Number(item.actionability) || 0,
    creativity: Number(item.creativity) || 0,
  };
}

function normalizeSessionSnapshot(raw: unknown): SessionExperimentSnapshot | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const snapshot = raw as Partial<SessionExperimentSnapshot>;
  if (!snapshot.task || typeof snapshot.task !== 'object' || !snapshot.config) return undefined;
  const task = snapshot.task as Partial<BenchmarkTask>;
  if (!task.id || !task.title || !task.description) return undefined;
  return {
    schemaVersion: Number(snapshot.schemaVersion) || 1,
    capturedAt: Number(snapshot.capturedAt) || Date.now(),
    config: {
      interventionMode: isInterventionMode(snapshot.config.interventionMode)
        ? snapshot.config.interventionMode
        : 'ondemand',
      checkpointInterval: Number(snapshot.config.checkpointInterval) || 5,
      copilotTimeout: Number(snapshot.config.copilotTimeout) || 15,
      taskId: String(snapshot.config.taskId || task.id),
      sessionId: String(snapshot.config.sessionId || ''),
    },
    task: {
      id: String(task.id),
      version: Math.max(1, Number(task.version) || 1),
      category:
        task.category === 'software-design' || task.category === 'creative-planning' || task.category === 'problem-solving'
          ? task.category
          : 'software-design',
      title: String(task.title),
      description: String(task.description),
      expectedDeliverables: Array.isArray(task.expectedDeliverables)
        ? task.expectedDeliverables.map((item) => String(item || ''))
        : [],
      evaluationRubric: Array.isArray(task.evaluationRubric)
        ? task.evaluationRubric.map((item) => ({
            dimension: String(item.dimension || ''),
            weight: Number(item.weight) || 0,
            description: String(item.description || ''),
            scoringGuide: {
              1: String(item.scoringGuide?.[1] || ''),
              3: String(item.scoringGuide?.[3] || ''),
              5: String(item.scoringGuide?.[5] || ''),
            },
          }))
        : [],
      difficulty: task.difficulty === 'easy' || task.difficulty === 'hard' ? task.difficulty : 'medium',
      maxRounds: Math.max(1, Number(task.maxRounds) || 20),
    },
  };
}

function normalizeEvaluationState(raw: unknown): EvaluationState {
  if (!raw || typeof raw !== 'object') return createEmptyEvaluationState();
  const item = raw as Partial<EvaluationState>;

  const experimentConfig =
    item.experimentConfig &&
    typeof item.experimentConfig === 'object' &&
    isInterventionMode(item.experimentConfig.interventionMode)
      ? {
          interventionMode: item.experimentConfig.interventionMode,
          checkpointInterval: Number(item.experimentConfig.checkpointInterval) || 5,
          copilotTimeout: Number(item.experimentConfig.copilotTimeout) || 15,
          taskId: item.experimentConfig.taskId || '',
          sessionId: item.experimentConfig.sessionId || '',
        }
      : null;

  const sessionLogs: SessionLog[] = Array.isArray(item.sessionLogs)
    ? item.sessionLogs.map((logRaw) => {
        const log = (logRaw || {}) as Partial<SessionLog>;
        return {
          sessionId: log.sessionId || `session-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          taskId: log.taskId || '',
          interventionMode: isInterventionMode(log.interventionMode) ? log.interventionMode : 'ondemand',
          startTime: Number(log.startTime) || Date.now(),
          endTime: Number(log.endTime) || Date.now(),
          messages: Array.isArray(log.messages) ? log.messages.map(normalizeMessage) : [],
          userInterventions: Array.isArray(log.userInterventions)
            ? log.userInterventions.map((it) => ({
                id: (it && typeof it.id === 'string' ? it.id : '') || `intervention-${Date.now()}`,
                type:
                  it?.type === 'periodic-checkpoint' ||
                  it?.type === 'critical-decision' ||
                  it?.type === 'copilot-prompt' ||
                  it?.type === 'manual' ||
                  it?.type === 'agent-request'
                    ? it.type
                    : 'manual',
                round: Number(it?.round) || 0,
                prompt: String(it?.prompt || ''),
                response: String(it?.response || ''),
                timestamp: Number(it?.timestamp) || Date.now(),
              }))
            : [],
          autoMetrics: normalizeAutoMetrics(log.autoMetrics) || {
            totalRounds: 0,
            totalTokens: 0,
            timeToCompletion: 0,
            agentUtilization: {},
            userInterventionCount: 0,
            userInterventionRounds: [],
            completeness: 0,
            correctness: 0,
            coherence: 0,
            actionability: 0,
            creativity: 0,
          },
          userScores: Array.isArray(log.userScores)
            ? log.userScores.map((score) => ({
                sessionId: score?.sessionId || log.sessionId || '',
                overallSatisfaction: Number(score?.overallSatisfaction) || 0,
                interventionHelpfulness: Number(score?.interventionHelpfulness) || 0,
                timingAppropriateness:
                  score?.timingAppropriateness == null ? undefined : Number(score.timingAppropriateness) || 0,
                desiredInterventionLevel: Number(score?.desiredInterventionLevel) || 0,
                dimensionScores:
                  score?.dimensionScores && typeof score.dimensionScores === 'object'
                    ? score.dimensionScores
                    : {},
                feedback: String(score?.feedback || ''),
                createdAt: Number(score?.createdAt) || Date.now(),
              }))
            : [],
          finalOutput: log.finalOutput || '',
          experimentSnapshot: normalizeSessionSnapshot(log.experimentSnapshot),
        };
      })
    : [];

  const userScores: UserScore[] = Array.isArray(item.userScores)
    ? item.userScores.map((score) => ({
        sessionId: score?.sessionId || '',
        overallSatisfaction: Number(score?.overallSatisfaction) || 0,
        interventionHelpfulness: Number(score?.interventionHelpfulness) || 0,
        timingAppropriateness:
          score?.timingAppropriateness == null ? undefined : Number(score.timingAppropriateness) || 0,
        desiredInterventionLevel: Number(score?.desiredInterventionLevel) || 0,
        dimensionScores:
          score?.dimensionScores && typeof score.dimensionScores === 'object' ? score.dimensionScores : {},
        feedback: String(score?.feedback || ''),
        createdAt: Number(score?.createdAt) || Date.now(),
      }))
    : [];

  return {
    experimentConfig,
    sessionLogs,
    userScores,
    autoMetrics: normalizeAutoMetrics(item.autoMetrics),
  };
}

export function createEvaluationArchive(evaluation: EvaluationState): EvaluationArchive {
  return {
    schemaVersion: EVALUATION_SCHEMA_VERSION,
    exportedAt: Date.now(),
    evaluation,
  };
}

function persistEvaluationState(evaluation: EvaluationState) {
  if (typeof window === 'undefined') return;
  void persistEvaluationMeta(evaluation);
}

function loadEvaluationStateFromStorage(): EvaluationState {
  return createEmptyEvaluationState();
}

export type AppStage = 'setup' | 'benchmark-setup' | 'benchmark-admin' | 'dashboard' | 'results';

export type AgentSeed = Omit<Agent, 'palette' | 'paletteSpec'> & {
  palette?: Partial<AgentPalette>;
  paletteSpec?: Partial<AgentPaletteSpec>;
};
type NewAgentInput = Omit<Agent, 'id' | 'palette' | 'paletteSpec'> & {
  palette?: Partial<AgentPalette>;
  paletteSpec?: Partial<AgentPaletteSpec>;
};

function clampPaletteValue(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function normalizePalette(palette?: Partial<AgentPalette>): AgentPalette {
  return {
    formality: clampPaletteValue(palette?.formality ?? 50),
    sentiment: clampPaletteValue(palette?.sentiment ?? 50),
    complexity: clampPaletteValue(palette?.complexity ?? 50),
  };
}

export function generatePaletteSpecByRole(roleRaw: string): AgentPaletteSpec {
  const role = (roleRaw || '').toLowerCase();
  const specByRole: Array<{ test: RegExp; spec: AgentPaletteSpec }> = [
    {
      test: /(产品|pm|product|项目经理)/i,
      spec: {
        formality: { left: '探索发散', right: '目标聚焦' },
        sentiment: { left: '用户价值', right: '商业价值' },
        complexity: { left: '战略视角', right: '执行细节' },
      },
    },
    {
      test: /(前端|后端|开发|工程师|engineer|developer|程序)/i,
      spec: {
        formality: { left: '快速试验', right: '稳健实现' },
        sentiment: { left: '性能优先', right: '开发效率' },
        complexity: { left: '技术深挖', right: '交付导向' },
      },
    },
    {
      test: /(设计|ui|ux|视觉|designer)/i,
      spec: {
        formality: { left: '创意表达', right: '设计规范' },
        sentiment: { left: '视觉冲击', right: '可用清晰' },
        complexity: { left: '细节打磨', right: '快速落地' },
      },
    },
    {
      test: /(测试|qa|quality|验收)/i,
      spec: {
        formality: { left: '严谨保守', right: '敏捷放行' },
        sentiment: { left: '风险优先', right: '覆盖广度' },
        complexity: { left: '手工验证', right: '自动化优先' },
      },
    },
    {
      test: /(架构|architect)/i,
      spec: {
        formality: { left: '前瞻架构', right: '务实落地' },
        sentiment: { left: '扩展弹性', right: '当前成本' },
        complexity: { left: '全局抽象', right: '具体实现' },
      },
    },
    {
      test: /(数据|算法|ai|ml|模型)/i,
      spec: {
        formality: { left: '探索实验', right: '结果稳定' },
        sentiment: { left: '模型精度', right: '推理效率' },
        complexity: { left: '复杂方法', right: '可解释简化' },
      },
    },
    {
      test: /(运维|devops|sre|平台)/i,
      spec: {
        formality: { left: '变更谨慎', right: '交付速度' },
        sentiment: { left: '稳定优先', right: '弹性创新' },
        complexity: { left: '人工控制', right: '自动化运维' },
      },
    },
  ];

  const matched = specByRole.find((item) => item.test.test(role));
  if (matched) return matched.spec;

  return {
    formality: { left: '发散思考', right: '结构表达' },
    sentiment: { left: '审慎判断', right: '积极推进' },
    complexity: { left: '深入分析', right: '简洁沟通' },
  };
}

function normalizePaletteSpec(role: string, spec?: Partial<AgentPaletteSpec>): AgentPaletteSpec {
  const base = generatePaletteSpecByRole(role);
  const normalizeSide = (value: string | undefined, fallback: string) =>
    value && value.trim() ? value.trim() : fallback;

  return {
    formality: {
      left: normalizeSide(spec?.formality?.left, base.formality.left),
      right: normalizeSide(spec?.formality?.right, base.formality.right),
    },
    sentiment: {
      left: normalizeSide(spec?.sentiment?.left, base.sentiment.left),
      right: normalizeSide(spec?.sentiment?.right, base.sentiment.right),
    },
    complexity: {
      left: normalizeSide(spec?.complexity?.left, base.complexity.left),
      right: normalizeSide(spec?.complexity?.right, base.complexity.right),
    },
  };
}

interface AppState {
  appStage: AppStage;
  mainTask: string;
  agents: Agent[];
  tasks: Task[];
  messages: Message[];
  interventionTimeline: UserIntervention[];
  evaluation: EvaluationState;
  
  setAppStage: (stage: AppStage) => void;
  setMainTask: (task: string) => void;
  setAgents: (agents: AgentSeed[]) => void;
  setMessages: (messages: Message[]) => void;
  clearWorkspace: () => void;
  
  addAgent: (agent: NewAgentInput) => void;
  updateAgent: (id: string, updates: Partial<Agent>) => void;
  
  addTask: (task: Omit<Task, 'id' | 'progress'> & { progress?: number }) => void;
  updateTask: (id: string, updates: Partial<Task>) => void;
  initializeTasksForAgents: (agents: AgentSeed[]) => void;
  syncTaskFromAgentMessage: (agentId: string, text: string) => void;
  tickBackgroundWork: (excludeAgentId?: string) => void;
  
  addMessage: (message: Omit<Message, 'id' | 'timestamp'>) => void;
  addInterventionEvent: (event: Omit<UserIntervention, 'id'>) => void;
  clearInterventionTimeline: () => void;

  setExperimentConfig: (config: ExperimentConfig | null) => void;
  setAutoMetrics: (metrics: AutoMetrics | null) => void;
  appendSessionLog: (log: SessionLog) => void;
  appendUserScore: (score: UserScore) => void;
  replaceEvaluationData: (payload: unknown) => void;
  hydrateEvaluation: (evaluation: EvaluationState) => void;
  clearEvaluationData: () => void;
  
  // Advanced actions
  autoAssignTasks: () => void;
  rescheduleTasksWithCPM: () => void;
}

export const useStore = create<AppState>((set, get) => ({
  appStage: 'setup',
  mainTask: '',
  agents: [],
  tasks: [],
  messages: [],
  interventionTimeline: [],
  evaluation: loadEvaluationStateFromStorage(),
  
  setAppStage: (stage) => set({ appStage: stage }),
  setMainTask: (task) => set({ mainTask: task }),
  setAgents: (agents) =>
    set({
      agents: agents.map((agent) => ({
        ...agent,
        palette: normalizePalette(agent.palette),
        paletteSpec: normalizePaletteSpec(agent.role, agent.paletteSpec),
      })),
    }),
  setMessages: (messages) =>
    set({
      messages,
    }),
  clearWorkspace: () =>
    set({
      mainTask: '',
      agents: [],
      tasks: [],
      messages: [],
      interventionTimeline: [],
    }),
  
  addAgent: (agent) => set((state) => ({
    agents: [
      ...state.agents,
      {
        ...agent,
        id: `agent-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        palette: normalizePalette(agent.palette),
        paletteSpec: normalizePaletteSpec(agent.role, agent.paletteSpec),
      },
    ]
  })),
  
  updateAgent: (id, updates) => set((state) => ({
    agents: state.agents.map((agent) => {
      if (agent.id !== id) return agent;
      const nextRole = updates.role ?? agent.role;
      const roleChanged = typeof updates.role === 'string' && updates.role !== agent.role;

      return {
        ...agent,
        ...updates,
        palette: updates.palette ? normalizePalette(updates.palette) : agent.palette,
        paletteSpec: updates.paletteSpec
          ? normalizePaletteSpec(nextRole, updates.paletteSpec)
          : roleChanged
            ? normalizePaletteSpec(nextRole, undefined)
            : agent.paletteSpec,
      };
    }),
  })),
  
  addTask: (task) => set((state) => ({
    tasks: [
      ...state.tasks,
      {
        ...task,
        id: `task-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        progress:
          task.progress ??
          (task.status === 'done' ? 100 : task.status === 'in-progress' ? 20 : 0),
      },
    ]
  })),
  
  updateTask: (id, updates) => set((state) => ({
    tasks: state.tasks.map(t => t.id === id ? { ...t, ...updates } : t)
  })),

  initializeTasksForAgents: (agentList) => set(() => {
    const now = Date.now();
    const seededTasks: Task[] = agentList.map((agent, index) => {
      const startDate = new Date(now + index * 45 * 60 * 1000);
      const endDate = new Date(startDate.getTime() + 90 * 60 * 1000);
      return {
        id: `task-seed-${Date.now()}-${index}`,
        title: `${agent.role} 初始协作`,
        agentId: agent.id,
        startDate,
        endDate,
        status: index === 0 ? 'in-progress' : 'todo',
        dependencies: [],
        progress: index === 0 ? 10 : 0,
      };
    });

    return { tasks: seededTasks };
  }),

  syncTaskFromAgentMessage: (agentId, text) => set((state) => {
    const now = new Date();
    const tasks = state.tasks.map((t) => ({ ...t }));
    const agent = state.agents.find((a) => a.id === agentId);

    const completePattern = /(已完成|完成了|完成本阶段|交付|已交付|done|任务完成)/i;
    const blockedPattern = /(阻塞|卡住|等待|待确认|需确认|依赖用户)/i;
    const milestonePattern = /(里程碑|阶段|产出|结果|总结|下一步|计划)/i;

    const deriveTitle = () => {
      const firstLine = text
        .replace(/@[^\s，。,.!?:：；]+/g, '')
        .split(/[\n。！？!?]/)
        .map((s) => s.trim())
        .find((s) => s.length >= 4);
      if (firstLine) return firstLine.slice(0, 26);
      const roleName = agent?.role || agent?.name || '代理';
      const agentTaskCount = tasks.filter((t) => t.agentId === agentId).length + 1;
      return `${roleName} 阶段任务 ${agentTaskCount}`;
    };

    const activeTask = tasks
      .filter((t) => t.agentId === agentId && t.status !== 'done')
      .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())[0];

    let target = activeTask;
    if (!target) {
      const lastDone = tasks
        .filter((t) => t.agentId === agentId)
        .sort((a, b) => b.startDate.getTime() - a.startDate.getTime())[0];
      target = {
        id: `task-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        title: deriveTitle(),
        agentId,
        startDate: now,
        endDate: new Date(now.getTime() + 90 * 60 * 1000),
        status: 'in-progress',
        dependencies: lastDone ? [lastDone.id] : [],
        progress: 8,
      };
      tasks.push(target);
    }

    if (completePattern.test(text)) {
      target.status = 'done';
      target.progress = 100;
      target.endDate = now;
      const finishedTaskId = target.id;

      const hasNextTodo = tasks.some(
        (t) =>
          t.agentId === agentId &&
          t.status === 'todo' &&
          t.dependencies.includes(finishedTaskId)
      );
      if (!hasNextTodo) {
        tasks.push({
          id: `task-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          title: `${agent?.role || agent?.name || '代理'} 下一阶段`,
          agentId,
          startDate: new Date(now.getTime() + 15 * 60 * 1000),
          endDate: new Date(now.getTime() + 105 * 60 * 1000),
          status: 'todo',
          dependencies: [finishedTaskId],
          progress: 0,
        });
      }
    } else {
      const step = milestonePattern.test(text) ? 26 : 14;
      target.progress = Math.min(95, Math.max(target.progress, 6) + step);
      target.status = blockedPattern.test(text) ? 'todo' : 'in-progress';
      const remaining = 100 - target.progress;
      const horizonMins = Math.max(30, Math.min(240, remaining * 2));
      target.endDate = new Date(now.getTime() + horizonMins * 60 * 1000);
    }

    return { tasks };
  }),

  tickBackgroundWork: (excludeAgentId) => set((state) => {
    const now = new Date();
    const tasks = state.tasks.map((t) => ({ ...t }));
    const targetAgentIds = state.agents
      .map((a) => a.id)
      .filter((id) => id !== excludeAgentId);

    targetAgentIds.forEach((agentId) => {
      const task = tasks
        .filter((t) => t.agentId === agentId && t.status !== 'done')
        .sort((a, b) => a.startDate.getTime() - b.startDate.getTime())[0];
      if (!task) return;

      if (task.status === 'todo') {
        task.status = 'in-progress';
      }
      task.progress = Math.min(95, Math.max(task.progress, 5) + 6);
      const remaining = 100 - task.progress;
      const horizonMins = Math.max(20, Math.min(180, remaining * 2));
      task.endDate = new Date(now.getTime() + horizonMins * 60 * 1000);
    });

    return { tasks };
  }),
  
  addMessage: (msg) => set((state) => {
    const newMessage: Message = {
      ...msg,
      id: `msg-${Date.now()}`,
      timestamp: new Date()
    };
    return { messages: [...state.messages, newMessage] };
  }),

  addInterventionEvent: (event) =>
    set((state) => ({
      interventionTimeline: [
        ...state.interventionTimeline,
        {
          ...event,
          id: `intervention-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        },
      ],
    })),

  clearInterventionTimeline: () =>
    set({
      interventionTimeline: [],
    }),

  setExperimentConfig: (config) =>
    set((state) => {
      const evaluation = {
        ...state.evaluation,
        experimentConfig: config,
      };
      persistEvaluationState(evaluation);
      return { evaluation };
    }),

  setAutoMetrics: (metrics) =>
    set((state) => {
      const evaluation = {
        ...state.evaluation,
        autoMetrics: metrics,
      };
      persistEvaluationState(evaluation);
      return { evaluation };
    }),

  appendSessionLog: (log) =>
    set((state) => {
      const evaluation = {
        ...state.evaluation,
        sessionLogs: [...state.evaluation.sessionLogs, log],
      };
      persistEvaluationState(evaluation);
      void saveSessionLog(log).catch((err) => console.warn('session 落盘失败', err));
      return { evaluation };
    }),

  appendUserScore: (score) =>
    set((state) => {
      const evaluation = {
        ...state.evaluation,
        userScores: [...state.evaluation.userScores, score],
      };
      persistEvaluationState(evaluation);
      return { evaluation };
    }),

  replaceEvaluationData: (payload) =>
    set(() => {
      const nextEvaluation = normalizeEvaluationState(
        payload && typeof payload === 'object' && 'evaluation' in (payload as Record<string, unknown>)
          ? (payload as { evaluation?: unknown }).evaluation
          : payload
      );
      persistEvaluationState(nextEvaluation);
      return { evaluation: nextEvaluation };
    }),

  hydrateEvaluation: (evaluation) =>
    set(() => {
      const next = normalizeEvaluationState(evaluation);
      return { evaluation: next };
    }),

  clearEvaluationData: () =>
    set((state) => {
      const evaluation = {
        ...state.evaluation,
        sessionLogs: [],
        userScores: [],
        autoMetrics: null,
      };
      persistEvaluationState(evaluation);
      return { evaluation };
    }),
  
  autoAssignTasks: () => set((state) => {
    // Simple heuristic for auto assignment
    const newTasks = [...state.tasks];
    const idleAgents = state.agents.filter(a => a.status === 'idle');
    
    newTasks.forEach(task => {
      if (!task.agentId && idleAgents.length > 0) {
        task.agentId = idleAgents[0].id;
        idleAgents.shift(); // Remove from idle list
      }
    });
    
    return { tasks: newTasks };
  }),
  
  rescheduleTasksWithCPM: () => {
    const state = get();
    if (state.tasks.length === 0) {
      state.addMessage({
        senderId: 'system',
        text: '当前无任务可调度。',
        type: 'system',
      });
      return;
    }
    try {
      const anchor = new Date();
      const result = computeCPMSchedule(state.tasks, anchor);
      set({ tasks: result.tasks });
      const cpLabel =
        result.criticalPath.length > 0
          ? result.criticalPath.slice(0, 3).join(' → ') +
            (result.criticalPath.length > 3 ? ' …' : '')
          : '无';
      state.addMessage({
        senderId: 'system',
        text: `CPM 调度完成：已按依赖拓扑重算 ${result.tasks.length} 个任务的起止时间；项目工期约 ${Math.round(result.projectDurationMinutes)} 分钟；关键路径：${cpLabel}。`,
        type: 'system',
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : '调度失败';
      state.addMessage({
        senderId: 'system',
        text: `CPM 调度失败：${msg}`,
        type: 'system',
      });
    }
  },
}));
