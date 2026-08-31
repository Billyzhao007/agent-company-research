/**
 * 关键路径法（CPM）任务调度：基于 dependencies 拓扑排序，重算 startDate / endDate。
 */

export interface SchedulableTask {
  id: string;
  startDate: Date;
  endDate: Date;
  dependencies: string[];
}

export interface CPMResult<T extends SchedulableTask = SchedulableTask> {
  tasks: T[];
  criticalPath: string[];
  projectDurationMinutes: number;
}

const MIN_DURATION_MINUTES = 15;

function durationMinutes(task: SchedulableTask): number {
  const mins = (task.endDate.getTime() - task.startDate.getTime()) / 60_000;
  return Math.max(MIN_DURATION_MINUTES, mins);
}

function topologicalSort(taskIds: string[], deps: Map<string, string[]>): string[] {
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();

  for (const id of taskIds) {
    inDegree.set(id, 0);
    adj.set(id, []);
  }

  for (const id of taskIds) {
    const taskDeps = deps.get(id) || [];
    for (const dep of taskDeps) {
      if (!taskIds.includes(dep)) continue;
      adj.get(dep)!.push(id);
      inDegree.set(id, (inDegree.get(id) || 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree) {
    if (deg === 0) queue.push(id);
  }

  const sorted: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    sorted.push(cur);
    for (const next of adj.get(cur) || []) {
      const nd = (inDegree.get(next) || 0) - 1;
      inDegree.set(next, nd);
      if (nd === 0) queue.push(next);
    }
  }

  if (sorted.length !== taskIds.length) {
    throw new Error('任务依赖存在环，无法进行 CPM 调度');
  }
  return sorted;
}

/**
 * 对任务列表执行 CPM 前向/后向 pass，以 anchorDate 为项目起点重算时间。
 */
export function rescheduleTasksWithCPM<T extends SchedulableTask>(
  tasks: T[],
  anchorDate: Date = new Date()
): CPMResult<T> {
  if (tasks.length === 0) {
    return { tasks: [], criticalPath: [], projectDurationMinutes: 0 };
  }

  const taskMap = new Map(tasks.map((t) => [t.id, { ...t }]));
  const ids = tasks.map((t) => t.id);
  const deps = new Map(ids.map((id) => [id, taskMap.get(id)!.dependencies.filter((d) => ids.includes(d))]));

  const sorted = topologicalSort(ids, deps);

  const es = new Map<string, number>();
  const ef = new Map<string, number>();
  const dur = new Map<string, number>();

  for (const id of sorted) {
    const task = taskMap.get(id)!;
    const d = durationMinutes(task);
    dur.set(id, d);
    const depEs = (deps.get(id) || []).map((dep) => ef.get(dep) ?? 0);
    const start = depEs.length > 0 ? Math.max(...depEs) : 0;
    es.set(id, start);
    ef.set(id, start + d);
  }

  const projectEnd = Math.max(...sorted.map((id) => ef.get(id) ?? 0));

  const ls = new Map<string, number>();
  const lf = new Map<string, number>();

  for (const id of [...sorted].reverse()) {
    const d = dur.get(id)!;
    const successors = sorted.filter((other) => (deps.get(other) || []).includes(id));
    if (successors.length === 0) {
      lf.set(id, projectEnd);
    } else {
      lf.set(id, Math.min(...successors.map((s) => ls.get(s) ?? projectEnd)));
    }
    ls.set(id, (lf.get(id) ?? projectEnd) - d);
  }

  const criticalPath = sorted.filter((id) => {
    const slack = (ls.get(id) ?? 0) - (es.get(id) ?? 0);
    return Math.abs(slack) < 0.001;
  });

  const anchorMs = anchorDate.getTime();
  const rescheduled = sorted.map((id) => {
    const task = taskMap.get(id)!;
    const startMin = es.get(id) ?? 0;
    const endMin = ef.get(id) ?? startMin + (dur.get(id) ?? MIN_DURATION_MINUTES);
    return {
      ...task,
      startDate: new Date(anchorMs + startMin * 60_000),
      endDate: new Date(anchorMs + endMin * 60_000),
    } as T;
  });

  return {
    tasks: rescheduled,
    criticalPath,
    projectDurationMinutes: projectEnd,
  };
}
