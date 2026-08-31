import { getBenchmarkTaskById } from '../benchmark/tasks';
import { useStore, type ExperimentConfig, type InterventionMode } from '../store';

export function createSessionId() {
  return `session-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
}

export function createExperimentConfig(
  taskId: string,
  interventionMode: InterventionMode
): ExperimentConfig {
  return {
    interventionMode,
    checkpointInterval: 5,
    copilotTimeout: 15,
    taskId,
    sessionId: createSessionId(),
  };
}

export function startExperimentSession(taskId: string, interventionMode: InterventionMode) {
  const task = getBenchmarkTaskById(taskId);
  if (!task) return { ok: false as const, error: '找不到 benchmark 任务' };

  const state = useStore.getState();
  const config = createExperimentConfig(taskId, interventionMode);

  state.clearWorkspace();
  state.setMainTask(`${task.title}\n${task.description}`);
  state.setAgents(
    task.recommendedAgents.map((agent, index) => ({
      id: `agent-${Date.now()}-${index}`,
      name: agent.name,
      role: agent.role,
      preferences: agent.preferences,
      status: 'idle',
    }))
  );
  const seededAgents = useStore.getState().agents;
  state.initializeTasksForAgents(seededAgents);
  state.setExperimentConfig(config);
  state.setAppStage('dashboard');
  state.addMessage({
    senderId: 'system',
    type: 'system',
    text: `Benchmark 实验已开始：${task.title}（模式：${interventionMode}）`,
  });

  return { ok: true as const, config, task };
}
