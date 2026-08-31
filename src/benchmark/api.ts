import type { BenchmarkTask, BenchmarkCategory } from '../store';
import { getRubricForCategory } from './rubrics';

function isBenchmarkCategory(value: unknown): value is BenchmarkCategory {
  return value === 'software-design' || value === 'creative-planning' || value === 'problem-solving';
}

function normalizeBenchmarkTask(raw: unknown): BenchmarkTask | null {
  if (!raw || typeof raw !== 'object') return null;
  const task = raw as Partial<BenchmarkTask>;
  if (!task.id || !task.title || !task.description || !isBenchmarkCategory(task.category)) return null;

  const difficulty: BenchmarkTask['difficulty'] =
    task.difficulty === 'easy' || task.difficulty === 'hard' ? task.difficulty : 'medium';
  const rubric =
    Array.isArray(task.evaluationRubric) && task.evaluationRubric.length
      ? task.evaluationRubric
      : getRubricForCategory(task.category);

  return {
    id: String(task.id).trim(),
    version: Math.max(1, Number(task.version) || 1),
    category: task.category,
    title: String(task.title).trim(),
    description: String(task.description).trim(),
    expectedDeliverables: Array.isArray(task.expectedDeliverables)
      ? task.expectedDeliverables.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    evaluationRubric: rubric.map((item) => ({
      ...item,
      scoringGuide: { ...item.scoringGuide },
    })),
    difficulty,
    recommendedAgents: Array.isArray(task.recommendedAgents)
      ? task.recommendedAgents
          .map((agent) => ({
            name: String(agent?.name || '').trim(),
            role: String(agent?.role || '').trim(),
            preferences: String(agent?.preferences || '').trim(),
          }))
          .filter((agent) => agent.name.length > 0)
      : [],
    maxRounds: Math.max(1, Number(task.maxRounds) || 20),
  };
}

export async function fetchCustomBenchmarkTasks() {
  const response = await fetch('/api/benchmarks');
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.error || '加载 benchmark 任务失败');
  }
  const list: unknown[] = Array.isArray(data.tasks) ? data.tasks : [];
  return list
    .map((item) => normalizeBenchmarkTask(item))
    .filter((item): item is BenchmarkTask => item != null);
}

export async function upsertCustomBenchmarkTask(task: BenchmarkTask) {
  const response = await fetch(`/api/benchmarks/${encodeURIComponent(task.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.error || '保存 benchmark 任务失败');
  }
  return normalizeBenchmarkTask(data.task);
}

export async function removeCustomBenchmarkTask(taskId: string) {
  const response = await fetch(`/api/benchmarks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.detail || data.error || '删除 benchmark 任务失败');
  }
  return data;
}

