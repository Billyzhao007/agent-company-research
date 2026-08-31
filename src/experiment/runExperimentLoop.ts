/**
 * 批量实验纯函数：从 ChatPanel UI 状态机抽出的 headless 协作循环。
 * 不依赖 React；通过 deps 注入 store/API 回调。
 */

import { createInterventionSignal, type InterventionSignal } from './InterventionEngine';
import type {
  Agent,
  ExperimentConfig,
  InterventionMode,
  Message,
  UserIntervention,
  UserInterventionType,
} from '../store';

export type InvitePayload = {
  name: string;
  role: string;
  preferences: string;
};

export type ChatTurnRequest = {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  agentRole: string;
  agentName: string;
  agentStyle: { formality: number; sentiment: number; complexity: number };
  agentPaletteSpec: Agent['paletteSpec'];
  mainTask: string;
  teamAgents: Array<{ name: string; role: string; palette: Agent['palette'] }>;
  mode: 'direct' | 'autonomous';
  enableInvite: boolean;
  allowUserMention: boolean;
};

export type ChatTurnResponse = {
  reply: string;
  invite?: InvitePayload | null;
};

export type ExperimentLoopState = {
  agents: Agent[];
  messages: Message[];
  mainTask: string;
  roundCount: number;
  isThinking: boolean;
  autoRunning: boolean;
  pendingIntervention: InterventionSignal | null;
  experimentConfig: ExperimentConfig | null;
};

export type ExperimentLoopDeps = {
  getState: () => ExperimentLoopState;
  chat: (req: ChatTurnRequest) => Promise<ChatTurnResponse>;
  enrichIntervention?: (
    signal: InterventionSignal,
    latestReply: string,
    mode: InterventionMode
  ) => Promise<InterventionSignal | null>;
  onMessage: (msg: Omit<Message, 'id' | 'timestamp'>) => void;
  onAgentStatus: (agentId: string, status: Agent['status']) => void;
  onAddAgent?: (agent: Omit<Agent, 'id' | 'palette' | 'paletteSpec'> & Partial<Pick<Agent, 'palette' | 'paletteSpec'>>) => void;
  onAddTask?: (task: {
    title: string;
    agentId: string | null;
    startDate: Date;
    endDate: Date;
    status: 'todo' | 'in-progress' | 'done';
    dependencies: string[];
  }) => void;
  onSyncTask?: (agentId: string, text: string) => void;
  onIntervention: (event: Omit<UserIntervention, 'id'>) => void;
  onRoundComplete: (round: number) => void;
  onPause: (signal: InterventionSignal) => void;
  onSetAutoRunning: (running: boolean) => void;
  onSetThinking: (thinking: boolean) => void;
  onSetPendingIntervention: (signal: InterventionSignal | null) => void;
  buildChatContext: () => Array<{ role: 'user' | 'assistant'; content: string }>;
  parseInviteLine: (raw: string) => { cleanedReply: string; invite: InvitePayload | null };
  sanitizeReply: (raw: string, agentName: string) => string;
  checkpointInterval?: number;
  copilotTimeout?: number;
  turnDelayMs?: number;
};

export type ExperimentLoopResult = {
  roundsCompleted: number;
  stoppedReason: 'max_rounds' | 'intervention' | 'error' | 'manual_stop' | 'no_agents';
  lastError?: string;
};

const INVITE_LINE_REGEX = /\[INVITE\]\s*([^|\n]+)\|([^|\n]+)\|([^\n]+)/i;

export function defaultParseInviteLine(rawReply: string) {
  const text = (rawReply || '').trim();
  if (!text) return { cleanedReply: '', invite: null as InvitePayload | null };
  const match = text.match(INVITE_LINE_REGEX);
  if (!match) return { cleanedReply: text, invite: null };
  const invite: InvitePayload = {
    name: match[1].trim(),
    role: match[2].trim(),
    preferences: match[3].trim(),
  };
  const cleanedReply = text.replace(match[0], '').trim();
  if (!invite.name || !invite.role) return { cleanedReply: text, invite: null };
  return { cleanedReply, invite };
}

export function defaultSanitizeReply(rawReply: string, agentName: string) {
  let text = (rawReply || '').trim();
  text = text.replace(/^\s*\[[^\]\n]{1,30}\](?:\s*[:：-]\s*|\s+)/, '');
  if (agentName) {
    const escaped = agentName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`^\\s*${escaped}\\s*[:：-]\\s*`, 'i'), '');
  }
  return text.trim();
}

/**
 * 执行单轮代理对话（对应 ChatPanel.runAgentTurn 核心逻辑）。
 */
export async function runSingleAgentTurn(
  deps: ExperimentLoopDeps,
  mode: InterventionMode,
  forcedAgentId?: string,
  turnIndexRef?: { current: number }
): Promise<{ paused: boolean; round: number }> {
  const state = deps.getState();
  if (state.isThinking || !state.agents.length) {
    return { paused: false, round: state.roundCount };
  }

  const idx = turnIndexRef?.current ?? 0;
  const selectedAgent = forcedAgentId
    ? state.agents.find((a) => a.id === forcedAgentId)
    : state.agents[idx % state.agents.length];

  if (!selectedAgent) return { paused: false, round: state.roundCount };
  if (turnIndexRef && !forcedAgentId) {
    turnIndexRef.current = (idx + 1) % Math.max(state.agents.length, 1);
  }

  deps.onSetThinking(true);
  state.agents.forEach((a) =>
    deps.onAgentStatus(a.id, a.id === selectedAgent.id ? 'working' : 'idle')
  );

  try {
    const response = await deps.chat({
      messages: deps.buildChatContext(),
      agentRole: selectedAgent.role,
      agentName: selectedAgent.name,
      agentStyle: selectedAgent.palette,
      agentPaletteSpec: selectedAgent.paletteSpec,
      mainTask: state.mainTask,
      teamAgents: state.agents.map((a) => ({ name: a.name, role: a.role, palette: a.palette })),
      mode: forcedAgentId ? 'direct' : 'autonomous',
      enableInvite: !forcedAgentId,
      allowUserMention: mode !== 'autonomous',
    });

    const parseInvite = deps.parseInviteLine ?? defaultParseInviteLine;
    const sanitize = deps.sanitizeReply ?? defaultSanitizeReply;
    const { cleanedReply, invite } = parseInvite(response.reply || '');
    const finalReply = sanitize(
      cleanedReply || `${selectedAgent.name} 已继续推进任务。`,
      selectedAgent.name
    );

    deps.onMessage({ senderId: selectedAgent.id, text: finalReply, type: 'text' });
    deps.onSyncTask?.(selectedAgent.id, finalReply);

    const latestState = deps.getState();
    latestState.agents.forEach((a) => deps.onAgentStatus(a.id, 'idle'));
    latestState.agents
      .filter((a) => finalReply.includes(`@${a.name}`))
      .forEach((a) => deps.onAgentStatus(a.id, 'waiting'));

    if (invite && deps.onAddAgent && deps.onAddTask) {
      const exists = latestState.agents.some(
        (a) => a.name.trim().toLowerCase() === invite.name.trim().toLowerCase()
      );
      if (!exists) {
        deps.onAddAgent({
          name: invite.name,
          role: invite.role,
          preferences: invite.preferences,
          status: 'idle',
        });
        deps.onAddTask({
          title: `${invite.role} 初始协作`,
          agentId: null,
          startDate: new Date(),
          endDate: new Date(Date.now() + 90 * 60 * 1000),
          status: 'todo',
          dependencies: [],
        });
        deps.onMessage({
          senderId: 'system',
          text: `${selectedAgent.name} 邀请新代理「${invite.name}（${invite.role}）」加入任务群聊。`,
          type: 'system',
        });
      }
    }

    const nextRound = state.roundCount + 1;
    deps.onRoundComplete(nextRound);

    const signal = createInterventionSignal({
      mode,
      round: nextRound,
      checkpointInterval: deps.checkpointInterval ?? 5,
      latestReply: finalReply,
      recentMessages: deps.getState().messages.slice(-8),
      copilotTimeout: deps.copilotTimeout ?? 15,
    });

    if (signal) {
      const enriched = deps.enrichIntervention
        ? await deps.enrichIntervention(signal, finalReply, mode)
        : signal;
      if (enriched) {
        deps.onSetPendingIntervention(enriched);
        deps.onSetAutoRunning(false);
        deps.onAgentStatus(selectedAgent.id, 'waiting');
        deps.onMessage({
          senderId: 'system',
          text: `${selectedAgent.name} 触发了用户介入点（${enriched.title}），已暂停自动协作。`,
          type: 'system',
        });
        deps.onPause(enriched);
        return { paused: true, round: nextRound };
      }
    }

    return { paused: false, round: nextRound };
  } catch (error) {
    const msg = error instanceof Error ? error.message : '未知错误';
    deps.onMessage({
      senderId: 'system',
      text: `${selectedAgent.name} 暂时无法回复：${msg}`,
      type: 'system',
    });
    throw error;
  } finally {
    deps.onAgentStatus(selectedAgent.id, 'idle');
    deps.onSetThinking(false);
  }
}

/**
 * 批量实验主循环：taskId 用于日志标识；mode 为介入策略；maxRounds 为上限。
 */
export async function runExperimentLoop(
  taskId: string,
  mode: InterventionMode,
  maxRounds: number,
  deps: ExperimentLoopDeps,
  options?: { stopWhen?: () => boolean }
): Promise<ExperimentLoopResult> {
  const turnIndexRef = { current: 0 };
  let roundsCompleted = 0;
  let lastError: string | undefined;

  while (true) {
    const state = deps.getState();
    if (options?.stopWhen?.()) {
      return { roundsCompleted, stoppedReason: 'manual_stop', lastError };
    }
    if (!state.autoRunning || state.pendingIntervention) {
      return {
        roundsCompleted,
        stoppedReason: state.pendingIntervention ? 'intervention' : 'manual_stop',
        lastError,
      };
    }
    if (state.roundCount >= maxRounds) {
      deps.onSetAutoRunning(false);
      deps.onMessage({
        senderId: 'system',
        text: `已完成 ${maxRounds} 轮自动协作（任务 ${taskId}，模式 ${mode}）。`,
        type: 'system',
      });
      return { roundsCompleted: state.roundCount, stoppedReason: 'max_rounds', lastError };
    }
    if (!state.agents.length) {
      return { roundsCompleted, stoppedReason: 'no_agents', lastError };
    }

    try {
      const { paused, round } = await runSingleAgentTurn(deps, mode, undefined, turnIndexRef);
      roundsCompleted = round;
      if (paused) {
        return { roundsCompleted, stoppedReason: 'intervention', lastError };
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : '未知错误';
      return { roundsCompleted, stoppedReason: 'error', lastError };
    }

    const delay = deps.turnDelayMs ?? 2200;
    await new Promise((r) => setTimeout(r, delay));
  }
}

export function recordInterventionResponse(
  deps: Pick<ExperimentLoopDeps, 'onIntervention'>,
  type: UserInterventionType,
  prompt: string,
  response: string,
  round: number
) {
  deps.onIntervention({ type, round, prompt, response, timestamp: Date.now() });
}
