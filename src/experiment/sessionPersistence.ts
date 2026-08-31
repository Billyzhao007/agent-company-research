/**
 * 会话持久化：替代 localStorage，读写 data/sessions/*.json
 */

import type { EvaluationState, SessionLog } from '../store';

const API_BASE = '/api';

export async function saveSessionLog(log: SessionLog): Promise<void> {
  const res = await fetch(`${API_BASE}/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(log),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail || data.error || '保存会话失败');
  }
}

export async function loadAllSessionLogs(): Promise<SessionLog[]> {
  const res = await fetch(`${API_BASE}/sessions`);
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data.sessions) ? data.sessions : [];
}

export async function loadEvaluationMeta(): Promise<EvaluationState> {
  const res = await fetch(`${API_BASE}/evaluation`);
  if (!res.ok) {
    return { experimentConfig: null, sessionLogs: [], userScores: [], autoMetrics: null };
  }
  return res.json();
}

export async function persistEvaluationMeta(evaluation: EvaluationState): Promise<void> {
  const res = await fetch(`${API_BASE}/evaluation`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(evaluation),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    console.warn('evaluation meta persist failed:', data.detail || data.error);
  }
}

export async function hydrateEvaluationFromDisk(): Promise<EvaluationState> {
  try {
    const [meta, sessions] = await Promise.all([loadEvaluationMeta(), loadAllSessionLogs()]);
    const sessionIds = new Set(sessions.map((s) => s.sessionId));
    const mergedLogs = [
      ...sessions,
      ...meta.sessionLogs.filter((s) => !sessionIds.has(s.sessionId)),
    ];
    return { ...meta, sessionLogs: mergedLogs };
  } catch {
    return { experimentConfig: null, sessionLogs: [], userScores: [], autoMetrics: null };
  }
}
