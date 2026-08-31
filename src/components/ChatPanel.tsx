import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import type { FormEvent } from 'react';
import { useStore, type UserInterventionType, type UserScore } from '../store';
import { Send, User, Bot, AlertCircle, Quote, X, ClipboardCheck } from 'lucide-react';
import { format } from 'date-fns';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { getBenchmarkTaskById } from '../benchmark/tasks';
import {
  buildCriticalOptionsFromReply,
  createInterventionSignal,
  type InterventionSignal,
} from '../experiment/InterventionEngine';
import { SessionLogger } from '../experiment/SessionLogger';
import { buildUnifiedScoreReport } from '../benchmark/unifiedScoring';
import { InterventionOverlay } from './InterventionOverlay';
import { EvaluationPanel } from './EvaluationPanel';

type InvitePayload = {
  name: string;
  role: string;
  preferences: string;
};

type MentionMeta = {
  name: string;
  role: string;
  kind: 'agent' | 'all' | 'user';
  status?: 'idle' | 'working' | 'waiting';
  preferences?: string;
};

const INVITE_LINE_REGEX = /\[INVITE\]\s*([^|\n]+)\|([^|\n]+)\|([^\n]+)/i;
const MENTION_TOKEN_REGEX = /@([^\s@，。,.!?:：；、()\]【】{}<>《》]+)/g;

function parseInviteLine(rawReply: string): { cleanedReply: string; invite: InvitePayload | null } {
  const text = (rawReply || '').trim();
  if (!text) return { cleanedReply: '', invite: null };

  const match = text.match(INVITE_LINE_REGEX);
  if (!match) return { cleanedReply: text, invite: null };

  const invite: InvitePayload = {
    name: match[1].trim(),
    role: match[2].trim(),
    preferences: match[3].trim(),
  };

  const cleanedReply = text.replace(match[0], '').trim();
  if (!invite.name || !invite.role) {
    return { cleanedReply: text, invite: null };
  }
  return { cleanedReply, invite };
}

function escapeRegExp(input: string) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function sanitizeAgentReply(rawReply: string, agentName: string) {
  let text = (rawReply || '').trim();
  // 去掉模型偶发输出的 [Alex] 说话人前缀
  text = text.replace(/^\s*\[[^\]\n]{1,30}\](?:\s*[:：-]\s*|\s+)/, '');
  // 去掉偶发输出的 "Alex: " 前缀
  if (agentName) {
    const namePattern = new RegExp(`^\\s*${escapeRegExp(agentName)}\\s*[:：-]\\s*`, 'i');
    text = text.replace(namePattern, '');
  }
  return text.trim();
}

function toSnippet(rawText: string, limit = 72) {
  const normalized = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= limit) return normalized;
  return `${normalized.slice(0, limit)}...`;
}

function withMentionLinksForMarkdown(rawText: string, mentionNames: string[]) {
  if (!rawText) return '';
  const whitelist = new Set(mentionNames.filter(Boolean));

  return rawText.replace(MENTION_TOKEN_REGEX, (full, token) => {
    if (!whitelist.has(token)) return full;
    return `[@${token}](#mention-${encodeURIComponent(token)})`;
  });
}

function safeDecodeURIComponent(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function buildChatContext(limit = 14) {
  const state = useStore.getState();
  const recent = state.messages.slice(-limit);
  const allMessagesMap = new Map(state.messages.map((m) => [m.id, m]));
  return recent.map((m) => {
    const replyTarget = m.replyToId ? allMessagesMap.get(m.replyToId) : null;
    const replyTargetSender =
      replyTarget == null
        ? ''
        : replyTarget.senderId === 'user'
          ? '用户'
          : replyTarget.senderId === 'system'
            ? '系统'
            : state.agents.find((a) => a.id === replyTarget.senderId)?.name || '代理';
    const replyPrefix =
      replyTarget == null
        ? ''
        : `（引用 ${replyTargetSender}: ${toSnippet(replyTarget.text, 44)}）\n`;

    if (m.senderId === 'user') {
      return { role: 'user' as const, content: `${replyPrefix}${m.text}` };
    }
    const senderName =
      m.senderId === 'system'
        ? '系统'
        : state.agents.find((a) => a.id === m.senderId)?.name || '代理';
    return { role: 'assistant' as const, content: `${senderName}：${replyPrefix}${m.text}` };
  });
}

function buildConversationForApi() {
  const state = useStore.getState();
  return state.messages.slice(-28).map((m) => {
    if (m.senderId === 'user') {
      return { role: 'user' as const, content: m.text };
    }
    const senderName =
      m.senderId === 'system'
        ? '系统'
        : state.agents.find((a) => a.id === m.senderId)?.name || '代理';
    return { role: 'assistant' as const, content: `${senderName}：${m.text}` };
  });
}

function modeLabel(mode: string) {
  if (mode === 'autonomous') return 'Fully Autonomous';
  if (mode === 'periodic') return 'Periodic Checkpoint';
  if (mode === 'critical') return 'Critical Decision Gate';
  if (mode === 'copilot') return 'Guided Co-pilot';
  return 'On-demand';
}

function hasConcreteDecisionOptions(options: string[]) {
  if (!Array.isArray(options) || options.length < 2) return false;
  const primary = options.slice(0, 2);
  return primary.every((item) => !/方案\s*[ab]\b|选项\s*[ab]\b|优先方案\s*[ab]\b/i.test(item || ''));
}

export const ChatPanel = () => {
  const {
    messages,
    agents,
    mainTask,
    addMessage,
    addAgent,
    addTask,
    updateAgent,
    syncTaskFromAgentMessage,
    tickBackgroundWork,
    interventionTimeline,
    addInterventionEvent,
    clearInterventionTimeline,
    evaluation,
    appendSessionLog,
    appendUserScore,
    setAutoMetrics,
    setAppStage,
  } = useStore();
  const experimentConfig = evaluation.experimentConfig;
  const benchmarkTask = useMemo(
    () => (experimentConfig ? getBenchmarkTaskById(experimentConfig.taskId) : null),
    [experimentConfig]
  );
  const interventionMode = experimentConfig?.interventionMode || 'ondemand';
  const maxRounds = benchmarkTask?.maxRounds || 40;

  const [input, setInput] = useState('');
  const [autoRunning, setAutoRunning] = useState(true);
  const [isThinking, setIsThinking] = useState(false);
  const [roundCount, setRoundCount] = useState(0);
  const [replyToMessageId, setReplyToMessageId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const startedRef = useRef(false);
  const turnIndexRef = useRef(0);
  const autoCooldownUntilRef = useRef(0);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionStart, setMentionStart] = useState<number | null>(null);
  const [mentionQuery, setMentionQuery] = useState('');
  const [activeMentionIndex, setActiveMentionIndex] = useState(0);
  const [pendingIntervention, setPendingIntervention] = useState<InterventionSignal | null>(null);
  const [evaluationOpen, setEvaluationOpen] = useState(false);
  const [submittingEvaluation, setSubmittingEvaluation] = useState(false);
  const roundRef = useRef(0);
  const loggerRef = useRef<SessionLogger | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  useEffect(() => {
    roundRef.current = roundCount;
  }, [roundCount]);

  useEffect(() => {
    if (!experimentConfig) {
      loggerRef.current = null;
      clearInterventionTimeline();
      return;
    }
    loggerRef.current = new SessionLogger({
      sessionId: experimentConfig.sessionId,
      taskId: experimentConfig.taskId,
      interventionMode: experimentConfig.interventionMode,
      experimentSnapshot: benchmarkTask
        ? {
            schemaVersion: 1,
            capturedAt: Date.now(),
            config: { ...experimentConfig },
            task: {
              id: benchmarkTask.id,
              version: benchmarkTask.version,
              category: benchmarkTask.category,
              title: benchmarkTask.title,
              description: benchmarkTask.description,
              expectedDeliverables: [...benchmarkTask.expectedDeliverables],
              evaluationRubric: benchmarkTask.evaluationRubric.map((item) => ({
                ...item,
                scoringGuide: { ...item.scoringGuide },
              })),
              difficulty: benchmarkTask.difficulty,
              maxRounds: benchmarkTask.maxRounds,
            },
          }
        : undefined,
    });
    clearInterventionTimeline();
    setRoundCount(0);
    roundRef.current = 0;
  }, [benchmarkTask, clearInterventionTimeline, experimentConfig]);

  const getSenderName = useCallback((id: string) => {
    if (id === 'user') return '我';
    if (id === 'system') return '系统';
    const agent = useStore.getState().agents.find((a) => a.id === id);
    return agent ? agent.name : '未知';
  }, []);

  const messageMap = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const replyToMessage = replyToMessageId ? messageMap.get(replyToMessageId) : null;
  const mentionNames = useMemo(
    () => ['所有代理', '我', '用户', ...agents.map((a) => a.name)],
    [agents]
  );
  const mentionMetaMap = useMemo(() => {
    const map = new Map<string, MentionMeta>();
    map.set('所有代理', {
      name: '所有代理',
      role: `群发通知（当前 ${agents.length} 个代理）`,
      kind: 'all',
    });
    map.set('用户', { name: '用户', role: '任务发起者', kind: 'user' });
    map.set('我', { name: '我', role: '当前用户', kind: 'user' });
    agents.forEach((agent) => {
      map.set(agent.name, {
        name: agent.name,
        role: agent.role,
        kind: 'agent',
        status: agent.status,
        preferences: agent.preferences,
      });
    });
    return map;
  }, [agents]);

  const mentionCandidates = useMemo(() => {
    const query = mentionQuery.trim().toLowerCase();
    const base = [
      { id: '__all__', name: '所有代理', role: '群发' },
      ...agents.map((a) => ({ id: a.id, name: a.name, role: a.role })),
    ];
    if (!query) return base;
    return base.filter((item) =>
      `${item.name} ${item.role}`.toLowerCase().includes(query)
    );
  }, [agents, mentionQuery]);

  const updateMentionState = useCallback((text: string, cursor: number) => {
    const left = text.slice(0, cursor);
    const atPos = left.lastIndexOf('@');
    if (atPos < 0) {
      setMentionOpen(false);
      setMentionStart(null);
      return;
    }

    const token = left.slice(atPos + 1);
    const prev = atPos > 0 ? left[atPos - 1] : '';
    const isValidPrefix = !prev || /\s|[，,。.!?:：；、([{]/.test(prev);
    const hasBreaker = /[\s@]/.test(token);

    if (!isValidPrefix || hasBreaker) {
      setMentionOpen(false);
      setMentionStart(null);
      return;
    }

    setMentionOpen(true);
    setMentionStart(atPos);
    setMentionQuery(token);
    setActiveMentionIndex(0);
  }, []);

  const applyMention = useCallback((name: string) => {
    const inputEl = inputRef.current;
    if (!inputEl || mentionStart == null) return;
    const cursor = inputEl.selectionStart ?? input.length;
    const before = input.slice(0, mentionStart);
    const after = input.slice(cursor);
    const insertText = `@${name} `;
    const nextValue = `${before}${insertText}${after}`;

    setInput(nextValue);
    setMentionOpen(false);
    setMentionStart(null);
    setMentionQuery('');
    setActiveMentionIndex(0);

    requestAnimationFrame(() => {
      inputEl.focus();
      const pos = before.length + insertText.length;
      inputEl.setSelectionRange(pos, pos);
    });
  }, [input, mentionStart]);

  const recordIntervention = useCallback(
    (type: UserInterventionType, prompt: string, response: string, round: number) => {
      addInterventionEvent({
        type,
        round,
        prompt,
        response,
        timestamp: Date.now(),
      });
    },
    [addInterventionEvent]
  );

  const enrichInterventionSignal = useCallback(
    async (signal: InterventionSignal, latestReply: string) => {
      if (interventionMode === 'periodic') {
        try {
          const response = await fetch('/api/summarize-progress', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: buildConversationForApi(),
              mainTask,
              taskTitle: benchmarkTask?.title || '',
            }),
          });
          if (response.ok) {
            const data = await response.json();
            return {
              ...signal,
              prompt: `${data.summary || '阶段协作进行中。'}\n\n当前进展：${data.currentProgress || '暂无'}\n建议：${data.recommendedAction || '继续推进。'}`,
              options:
                Array.isArray(data.openQuestions) && data.openQuestions.length
                  ? data.openQuestions.slice(0, 3)
                  : signal.options,
            };
          }
        } catch {
          // keep local signal fallback
        }
      }

      if (interventionMode === 'critical') {
        try {
          const response = await fetch('/api/detect-decision-point', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: buildConversationForApi(),
              latestReply,
              mainTask,
            }),
          });
          if (response.ok) {
            const data = await response.json();
            if (!data.shouldIntervene) return null;
            const modelOptions = Array.isArray(data.options)
              ? data.options.map((item: unknown) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)
              : [];
            return {
              ...signal,
              prompt: data.prompt || signal.prompt,
              options: hasConcreteDecisionOptions(modelOptions)
                ? modelOptions.slice(0, 3)
                : buildCriticalOptionsFromReply(latestReply),
            };
          }
        } catch {
          // keep local signal fallback
        }
      }

      if (interventionMode === 'copilot') {
        try {
          const response = await fetch('/api/generate-user-prompt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              messages: buildConversationForApi(),
              latestReply,
              mainTask,
            }),
          });
          if (response.ok) {
            const data = await response.json();
            return {
              ...signal,
              title: data.title || signal.title,
              prompt: data.prompt || signal.prompt,
              options: Array.isArray(data.options) && data.options.length ? data.options : signal.options,
              timeoutSeconds: Number(data.timeoutSeconds) || signal.timeoutSeconds,
            };
          }
        } catch {
          // keep local signal fallback
        }
      }

      return signal;
    },
    [benchmarkTask?.title, interventionMode, mainTask]
  );

  const runAgentTurn = useCallback(
    async (forcedAgentId?: string) => {
      if (isThinking) return;

      const state = useStore.getState();
      const currentAgents = state.agents;
      if (!currentAgents.length) return;

      const selectedAgent = forcedAgentId
        ? currentAgents.find((a) => a.id === forcedAgentId)
        : currentAgents[turnIndexRef.current % currentAgents.length];

      if (!selectedAgent) return;
      if (!forcedAgentId) {
        turnIndexRef.current = (turnIndexRef.current + 1) % Math.max(currentAgents.length, 1);
      }

      setIsThinking(true);
      currentAgents.forEach((a) => updateAgent(a.id, { status: a.id === selectedAgent.id ? 'working' : 'idle' }));

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: buildChatContext(),
            agentRole: selectedAgent.role,
            agentName: selectedAgent.name,
            agentStyle: selectedAgent.palette,
            agentPaletteSpec: selectedAgent.paletteSpec,
            mainTask,
            teamAgents: currentAgents.map((a) => ({
              name: a.name,
              role: a.role,
              palette: a.palette,
            })),
            mode: forcedAgentId ? 'direct' : 'autonomous',
            enableInvite: !forcedAgentId,
            allowUserMention: interventionMode !== 'autonomous',
          }),
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          addMessage({
            senderId: 'system',
            text: `${selectedAgent.name} 回复失败：${data.detail || data.error || response.statusText}`,
            type: 'system',
          });
          return;
        }

        const rawReply = typeof data.reply === 'string' ? data.reply : '';
        const { cleanedReply, invite } = parseInviteLine(rawReply);
        const finalReply = sanitizeAgentReply(
          cleanedReply || `${selectedAgent.name} 已继续推进任务。`,
          selectedAgent.name
        );

        addMessage({
          senderId: selectedAgent.id,
          text: finalReply,
          type: 'text',
        });
        syncTaskFromAgentMessage(selectedAgent.id, finalReply);

        // 更新代理状态：被提及的代理标记为等待协作
        const latestAgents = useStore.getState().agents;
        latestAgents.forEach((a) => updateAgent(a.id, { status: 'idle' }));
        latestAgents
          .filter((a) => finalReply.includes(`@${a.name}`))
          .forEach((a) => updateAgent(a.id, { status: 'waiting' }));

        // 自动模式下允许代理邀请新角色
        if (invite) {
          const exists = latestAgents.some(
            (a) => a.name.trim().toLowerCase() === invite.name.trim().toLowerCase()
          );
          if (!exists) {
            addAgent({
              name: invite.name,
              role: invite.role,
              preferences: invite.preferences,
              status: 'idle',
            });
            const createdAgent = useStore
              .getState()
              .agents.find((a) => a.name.trim().toLowerCase() === invite.name.trim().toLowerCase());
            addTask({
              title: `${invite.role} 初始协作`,
              agentId: createdAgent?.id || null,
              startDate: new Date(),
              endDate: new Date(Date.now() + 90 * 60 * 1000),
              status: 'todo',
              dependencies: [],
            });
            addMessage({
              senderId: 'system',
              text: `${selectedAgent.name} 邀请新代理「${invite.name}（${invite.role}）」加入任务群聊。`,
              type: 'system',
            });
          }
        }

        const nextRound = roundRef.current + 1;
        roundRef.current = nextRound;
        setRoundCount(nextRound);

        const interventionSignal = createInterventionSignal({
          mode: interventionMode,
          round: nextRound,
          checkpointInterval: experimentConfig?.checkpointInterval || 5,
          latestReply: finalReply,
          recentMessages: useStore.getState().messages.slice(-8),
          copilotTimeout: experimentConfig?.copilotTimeout || 15,
        });

        if (interventionSignal) {
          const enriched = await enrichInterventionSignal(interventionSignal, finalReply);
          if (enriched) {
            setPendingIntervention(enriched);
            setAutoRunning(false);
            updateAgent(selectedAgent.id, { status: 'waiting' });
            addMessage({
              senderId: 'system',
              text: `${selectedAgent.name} 触发了用户介入点（${enriched.title}），已暂停自动协作。`,
              type: 'system',
            });
          }
        }
      } catch (error) {
        console.error('Agent turn error:', error);
        addMessage({
          senderId: 'system',
          text: `${selectedAgent.name} 暂时无法回复，请检查网络或后端服务。`,
          type: 'system',
        });
      } finally {
        updateAgent(selectedAgent.id, { status: 'idle' });
        setIsThinking(false);
      }
    },
    [
      addAgent,
      addMessage,
      addTask,
      enrichInterventionSignal,
      experimentConfig?.checkpointInterval,
      experimentConfig?.copilotTimeout,
      isThinking,
      interventionMode,
      mainTask,
      syncTaskFromAgentMessage,
      updateAgent,
    ]
  );

  // 进入群聊后自动开启“代理自由协作”
  useEffect(() => {
    if (startedRef.current || agents.length === 0) return;
    startedRef.current = true;
    const pmIndex = agents.findIndex(
      (a) => /产品|product|pm|项目经理/i.test(`${a.role} ${a.name}`)
    );
    if (pmIndex >= 0) {
      turnIndexRef.current = pmIndex;
    }
    addMessage({
      senderId: 'system',
      text:
        interventionMode === 'ondemand'
          ? '代理自由协作已开始：各角色会在群聊中自动讨论、互相 @ 并推进任务。若存在产品经理，将优先由其发起讨论。'
          : `实验已开始（${modeLabel(interventionMode)}）：系统将按当前模式决定用户介入时机。`,
      type: 'system',
    });
  }, [agents, addMessage, interventionMode]);

  useEffect(() => {
    if (!autoRunning || isThinking || agents.length === 0 || pendingIntervention) return;
    if (roundCount >= maxRounds) {
      setAutoRunning(false);
      addMessage({
        senderId: 'system',
        text: `已完成 ${maxRounds} 轮自动协作，系统已暂停。你可以手动继续或结束实验评分。`,
        type: 'system',
      });
      return;
    }

    const coolDownMs = Math.max(0, autoCooldownUntilRef.current - Date.now());
    const timer = setTimeout(() => {
      void runAgentTurn();
    }, 2200 + coolDownMs);

    return () => clearTimeout(timer);
  }, [addMessage, agents.length, autoRunning, isThinking, maxRounds, pendingIntervention, roundCount, runAgentTurn]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    const userMessageText = input;
    setInput('');
    setMentionOpen(false);
    setMentionQuery('');
    setMentionStart(null);
    setActiveMentionIndex(0);

    addMessage({
      senderId: 'user',
      text: userMessageText,
      type: 'text',
      replyToId: replyToMessageId ?? undefined,
    });
    if (experimentConfig) {
      recordIntervention('manual', '用户主动输入', userMessageText, roundRef.current);
    }
    setReplyToMessageId(null);

    if (userMessageText.includes('@所有代理')) {
      setAutoRunning(true);
      addMessage({
        senderId: 'system',
        text: '已通知所有代理继续协作。',
        type: 'system',
      });
      if (!isThinking) {
        void runAgentTurn();
      }
      return;
    }

    const mentionedAgent = agents.find((a) => userMessageText.includes(`@${a.name}`));
    if (mentionedAgent) {
      autoCooldownUntilRef.current = Date.now() + 7000;
      tickBackgroundWork(mentionedAgent.id);
      void runAgentTurn(mentionedAgent.id);
      return;
    }

    if (interventionMode !== 'ondemand' && !isThinking) {
      setAutoRunning(true);
      void runAgentTurn();
    }
  };

  const handleInterventionSubmit = (response: string) => {
    if (!pendingIntervention) return;
    const note = response.trim();
    if (note) {
      addMessage({
        senderId: 'user',
        text: note,
        type: 'text',
        meta: {
          interventionType: pendingIntervention.type,
          round: pendingIntervention.round,
        },
      });
      recordIntervention(
        pendingIntervention.type,
        pendingIntervention.prompt,
        note,
        pendingIntervention.round
      );
    }
    setPendingIntervention(null);
    if (interventionMode !== 'ondemand') {
      setAutoRunning(true);
      if (!isThinking) {
        void runAgentTurn();
      }
    }
  };

  const handleInterventionSkip = () => {
    if (!pendingIntervention) return;
    recordIntervention(
      pendingIntervention.type,
      pendingIntervention.prompt,
      '[skip]',
      pendingIntervention.round
    );
    setPendingIntervention(null);
    if (interventionMode !== 'ondemand') {
      setAutoRunning(true);
    }
  };

  const handleSubmitEvaluation = async (score: UserScore) => {
    if (!experimentConfig || !benchmarkTask || !loggerRef.current) return;
    setSubmittingEvaluation(true);
    try {
      const response = await fetch('/api/evaluate-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: buildConversationForApi(),
          rubric: benchmarkTask.evaluationRubric,
          expectedDeliverables: benchmarkTask.expectedDeliverables,
          mainTask,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || data.error || '自动评估失败');
      }

      const judgeScores = {
        completeness: Number(data.completeness),
        correctness: Number(data.correctness),
        coherence: Number(data.coherence),
        actionability: Number(data.actionability),
        creativity: Number(data.creativity),
      };
      const unifiedReport = buildUnifiedScoreReport(
        judgeScores,
        benchmarkTask.evaluationRubric,
        benchmarkTask.category
      );

      const allMessages = useStore.getState().messages;
      const latestAgentOutput =
        [...allMessages]
          .reverse()
          .find((item) => item.senderId !== 'user' && item.senderId !== 'system')?.text || '';
      const sessionLog = loggerRef.current.buildLog({
        messages: allMessages,
        interventions: interventionTimeline,
        finalOutput: latestAgentOutput,
        userScores: [score],
        judgeScores,
        unifiedReport,
      });

      appendUserScore(score);
      setAutoMetrics(sessionLog.autoMetrics);
      appendSessionLog(sessionLog);
      setEvaluationOpen(false);
      setAppStage('results');
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误';
      alert(`提交评分失败：${message}`);
    } finally {
      setSubmittingEvaluation(false);
    }
  };

  const getAvatarColor = (id: string) => {
    if (id === 'user') return 'bg-blue-500';
    if (id === 'system') return 'bg-gray-500';
    // Generate color based on agent id
    const colors = ['bg-green-500', 'bg-purple-500', 'bg-pink-500', 'bg-indigo-500', 'bg-yellow-500'];
    const index = id.split('-')[1] ? parseInt(id.split('-')[1]) % colors.length : 0;
    return colors[index];
  };

  return (
    <div className="flex-1 flex flex-col bg-gray-50 h-full">
      <div className="p-4 border-b border-gray-200 bg-white flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-gray-800">群聊协作</h2>
          <p className="text-xs text-gray-500 mt-1">
            {isThinking
              ? '当前有代理正在思考...'
              : autoRunning
                ? `自动协作进行中（已完成 ${roundCount} 轮）`
                : `自动协作已暂停（已完成 ${roundCount} 轮）`}
          </p>
          {experimentConfig && (
            <p className="text-[11px] text-indigo-600 mt-1">
              实验模式：{modeLabel(interventionMode)} · 任务：{benchmarkTask?.title || experimentConfig.taskId}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {experimentConfig && (
            <button
              onClick={() => setEvaluationOpen(true)}
              disabled={submittingEvaluation}
              className="text-xs px-3 py-1.5 rounded-md border bg-indigo-50 text-indigo-700 border-indigo-300 disabled:opacity-50 inline-flex items-center gap-1"
            >
              <ClipboardCheck size={14} />
              结束并评分
            </button>
          )}
          <button
            onClick={() => setAutoRunning((v) => !v)}
            className={`text-xs px-3 py-1.5 rounded-md border ${
              autoRunning
                ? 'bg-amber-50 text-amber-700 border-amber-300'
                : 'bg-green-50 text-green-700 border-green-300'
            }`}
          >
            {autoRunning ? '暂停自动协作' : '继续自动协作'}
          </button>
          <button
            onClick={() => void runAgentTurn()}
            disabled={isThinking || agents.length === 0}
            className="text-xs px-3 py-1.5 rounded-md border bg-white text-gray-700 border-gray-300 disabled:opacity-50"
          >
            下一轮
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => {
          const isUser = msg.senderId === 'user';
          const isSystem = msg.senderId === 'system';

          if (isSystem) {
            return (
              <div key={msg.id} className="flex justify-center my-4">
                <span className="bg-gray-200 text-gray-600 text-xs py-1 px-3 rounded-full flex items-center">
                  <AlertCircle size={12} className="mr-1" />
                  {msg.text}
                </span>
              </div>
            );
          }

          const quoted = msg.replyToId ? messageMap.get(msg.replyToId) : null;
          const quotedSender = quoted ? getSenderName(quoted.senderId) : '';
          const quotedSnippet = quoted ? toSnippet(quoted.text, 62) : '';
          const mentionClass = isUser ? 'text-blue-100' : 'text-blue-600';
          const linkClass = isUser ? 'text-blue-100 underline' : 'text-blue-600 underline';
          const tooltipClass = isUser
            ? 'bg-blue-700/95 border-blue-300 text-blue-50'
            : 'bg-white border-gray-200 text-gray-700';

          return (
            <div key={msg.id} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div className={`flex max-w-[70%] ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
                <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-white ${getAvatarColor(msg.senderId)} ${isUser ? 'ml-3' : 'mr-3'}`}>
                  {isUser ? <User size={16} /> : <Bot size={16} />}
                </div>
                
                <div className={`flex flex-col min-w-0 ${isUser ? 'items-end' : 'items-start'}`}>
                  <div className="text-xs text-gray-500 mb-1 mx-1 flex items-center gap-2">
                    <span>{getSenderName(msg.senderId)} • {format(msg.timestamp, 'HH:mm')}</span>
                    <button
                      type="button"
                      className="text-blue-600 hover:underline inline-flex items-center gap-1"
                      onClick={() => {
                        setReplyToMessageId(msg.id);
                        inputRef.current?.focus();
                      }}
                    >
                      <Quote size={12} />
                      引用
                    </button>
                  </div>
                  {quoted && (
                    <div
                      className={`mb-1 w-full max-w-full overflow-hidden rounded-md border px-2 py-1 text-xs ${
                        isUser
                          ? 'bg-blue-500/20 border-blue-300 text-blue-100'
                          : 'bg-gray-100 border-gray-200 text-gray-600'
                      }`}
                    >
                      <div className="font-medium">{quotedSender}</div>
                      <div className="truncate">{quotedSnippet}</div>
                    </div>
                  )}
                  <div className={`px-4 py-2 rounded-2xl shadow-sm ${
                    isUser ? 'bg-blue-600 text-white rounded-tr-none' : 'bg-white text-gray-800 border border-gray-200 rounded-tl-none'
                  }`}>
                    <div className={isUser ? 'max-w-none min-w-0 overflow-hidden text-white break-words' : 'max-w-none min-w-0 overflow-hidden text-gray-800 break-words'}>
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          p: ({ children }) => <p className="my-1 leading-relaxed break-words">{children}</p>,
                          ul: ({ children }) => <ul className="my-1 ml-4 list-disc">{children}</ul>,
                          ol: ({ children }) => <ol className="my-1 ml-4 list-decimal">{children}</ol>,
                          pre: ({ children }) => (
                            <pre
                              className={`my-1 max-w-full overflow-x-auto rounded-md p-2 ${
                                isUser ? 'bg-blue-500/40 text-blue-50' : 'bg-gray-100 text-gray-700'
                              }`}
                            >
                              {children}
                            </pre>
                          ),
                          code: ({ children }) => (
                            <code
                              className={`px-1 py-0.5 rounded text-[12px] ${
                                isUser ? 'bg-blue-500/40 text-blue-50' : 'bg-gray-100 text-gray-700'
                              }`}
                            >
                              {children}
                            </code>
                          ),
                          a: ({ href, children }) => {
                            if ((href || '').startsWith('#mention-')) {
                              const key = safeDecodeURIComponent((href || '').slice('#mention-'.length));
                              const meta = mentionMetaMap.get(key);
                              const statusText =
                                meta?.status === 'working'
                                  ? '正在执行任务'
                                  : meta?.status === 'waiting'
                                    ? '等待确认'
                                    : '待命';

                              return (
                                <span className="relative inline-block align-baseline group">
                                  <span className={`font-semibold ${mentionClass}`}>{children}</span>
                                  <span
                                    className={`pointer-events-none absolute left-0 top-full z-20 mt-1 w-56 rounded-md border px-2 py-1.5 text-[11px] leading-relaxed shadow-md opacity-0 transition-opacity group-hover:opacity-100 ${tooltipClass}`}
                                  >
                                    <span className="block font-semibold">@{meta?.name || key}</span>
                                    <span className="block opacity-80">{meta?.role || '提及对象'}</span>
                                    {meta?.kind === 'agent' && (
                                      <>
                                        <span className="mt-1 block">状态：{statusText}</span>
                                        {!!meta.preferences && (
                                          <span className="block opacity-80">
                                            偏好：{toSnippet(meta.preferences, 32)}
                                          </span>
                                        )}
                                      </>
                                    )}
                                  </span>
                                </span>
                              );
                            }
                            return (
                              <a href={href} target="_blank" rel="noreferrer" className={linkClass}>
                                {children}
                              </a>
                            );
                          },
                        }}
                      >
                        {withMentionLinksForMarkdown(msg.text, mentionNames)}
                      </ReactMarkdown>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      <div className="p-4 bg-white border-t border-gray-200">
        <form onSubmit={handleSend} className="relative flex items-center space-x-2">
          {replyToMessage && (
            <div className="absolute -top-9 left-0 right-14 flex items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs shadow-sm">
              <div className="min-w-0">
                <span className="text-blue-700 font-medium">
                  引用 {getSenderName(replyToMessage.senderId)}：
                </span>
                <span className="text-blue-900 ml-1">{toSnippet(replyToMessage.text, 54)}</span>
              </div>
              <button
                type="button"
                onClick={() => setReplyToMessageId(null)}
                className="text-blue-600 hover:text-blue-800 shrink-0"
                title="取消引用"
              >
                <X size={14} />
              </button>
            </div>
          )}
          {mentionOpen && mentionCandidates.length > 0 && (
            <div className="absolute bottom-14 left-0 right-14 z-20 max-h-56 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
              {mentionCandidates.map((candidate, idx) => (
                <button
                  key={candidate.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    applyMention(candidate.name);
                  }}
                  className={`w-full px-3 py-2 text-left hover:bg-blue-50 ${
                    idx === activeMentionIndex ? 'bg-blue-50' : 'bg-white'
                  }`}
                >
                  <div className="text-sm font-medium text-gray-800">@{candidate.name}</div>
                  <div className="text-xs text-gray-500">{candidate.role}</div>
                </button>
              ))}
            </div>
          )}
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => {
              const next = e.target.value;
              setInput(next);
              updateMentionState(next, e.target.selectionStart ?? next.length);
            }}
            onClick={(e) => {
              const el = e.currentTarget;
              updateMentionState(el.value, el.selectionStart ?? el.value.length);
            }}
            onKeyUp={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') return;
              const el = e.currentTarget;
              updateMentionState(el.value, el.selectionStart ?? el.value.length);
            }}
            onKeyDown={(e) => {
              if (!mentionOpen || mentionCandidates.length === 0) return;
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveMentionIndex((i) => (i + 1) % mentionCandidates.length);
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveMentionIndex((i) =>
                  i === 0 ? mentionCandidates.length - 1 : i - 1
                );
                return;
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                applyMention(mentionCandidates[activeMentionIndex].name);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setMentionOpen(false);
                setMentionStart(null);
                setMentionQuery('');
              }
            }}
            placeholder="输入消息（可 @代理名，或 @所有代理 继续自动协作）..."
            className="flex-1 p-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="p-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <Send size={20} />
          </button>
        </form>
      </div>

      <InterventionOverlay
        key={
          pendingIntervention
            ? `${pendingIntervention.type}-${pendingIntervention.round}`
            : 'no-intervention'
        }
        open={pendingIntervention != null}
        title={pendingIntervention?.title || ''}
        prompt={pendingIntervention?.prompt || ''}
        options={pendingIntervention?.options || []}
        timeoutSeconds={pendingIntervention?.timeoutSeconds}
        interventionType={pendingIntervention?.type || 'manual'}
        onSubmit={handleInterventionSubmit}
        onSkip={handleInterventionSkip}
      />

      <EvaluationPanel
        open={evaluationOpen}
        sessionId={experimentConfig?.sessionId || ''}
        mode={interventionMode}
        rubric={benchmarkTask?.evaluationRubric || []}
        onClose={() => setEvaluationOpen(false)}
        onSubmit={handleSubmitEvaluation}
      />
    </div>
  );
};
