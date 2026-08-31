import { useEffect, useMemo, useState } from 'react';
import { FlaskConical, ArrowLeft, PlayCircle, Settings } from 'lucide-react';
import { fetchCustomBenchmarkTasks } from '../benchmark/api';
import { BENCHMARK_TASKS, getAllBenchmarkTasks, setRuntimeBenchmarkTasks } from '../benchmark/tasks';
import { startExperimentSession } from '../experiment/ExperimentStore';
import { useStore, type InterventionMode } from '../store';

const modeOptions: Array<{
  id: InterventionMode;
  title: string;
  description: string;
}> = [
  {
    id: 'autonomous',
    title: 'Mode 0 · Fully Autonomous',
    description: '用户不参与，系统自动协作推进。',
  },
  {
    id: 'periodic',
    title: 'Mode 1 · Periodic Checkpoint',
    description: '每隔固定轮次暂停，请用户审阅。',
  },
  {
    id: 'critical',
    title: 'Mode 2 · Critical Decision Gate',
    description: '检测关键决策点时请求用户介入。',
  },
  {
    id: 'ondemand',
    title: 'Mode 3 · On-demand',
    description: '用户和代理可随时触发介入（当前模式）。',
  },
  {
    id: 'copilot',
    title: 'Mode 4 · Guided Co-pilot',
    description: '每轮给出快速选项，用户可快速引导方向。',
  },
];

export function BenchmarkSetup() {
  const setAppStage = useStore((state) => state.setAppStage);
  const [tasks, setTasks] = useState(BENCHMARK_TASKS);
  const [selectedTaskId, setSelectedTaskId] = useState(BENCHMARK_TASKS[0]?.id || '');
  const [selectedMode, setSelectedMode] = useState<InterventionMode>('ondemand');
  const [loadingTasks, setLoadingTasks] = useState(false);

  const loadTasks = async () => {
    setLoadingTasks(true);
    try {
      const customTasks = await fetchCustomBenchmarkTasks();
      setRuntimeBenchmarkTasks(customTasks);
      const merged = getAllBenchmarkTasks();
      setTasks(merged);
      if (merged.length > 0 && !merged.some((task) => task.id === selectedTaskId)) {
        setSelectedTaskId(merged[0].id);
      }
    } catch {
      setRuntimeBenchmarkTasks([]);
      setTasks(getAllBenchmarkTasks());
    } finally {
      setLoadingTasks(false);
    }
  };

  useEffect(() => {
    void loadTasks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedTask = useMemo(
    () => tasks.find((task) => task.id === selectedTaskId) || null,
    [selectedTaskId, tasks]
  );

  const handleStart = () => {
    const result = startExperimentSession(selectedTaskId, selectedMode);
    if (!result.ok) {
      alert(result.error);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-6xl rounded-2xl border border-gray-200 bg-white p-6 shadow-lg">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
              <FlaskConical className="text-indigo-600" size={24} />
              User Intervention Research
            </h1>
            <p className="mt-1 text-sm text-gray-500">
              选择 benchmark 任务与用户介入模式，启动多代理实验。
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAppStage('benchmark-admin')}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-sm text-indigo-700 hover:bg-indigo-100"
            >
              <Settings size={16} />
              管理 Benchmark
            </button>
            <button
              type="button"
              onClick={() => setAppStage('setup')}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
            >
              <ArrowLeft size={16} />
              返回普通模式
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div>
            <h2 className="mb-3 text-sm font-semibold text-gray-700">1) 选择 Benchmark 任务</h2>
            <div className="max-h-[560px] space-y-3 overflow-y-auto pr-2">
              {tasks.map((task) => {
                const active = task.id === selectedTaskId;
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => setSelectedTaskId(task.id)}
                    className={`w-full rounded-xl border p-4 text-left transition ${
                      active
                        ? 'border-indigo-400 bg-indigo-50'
                        : 'border-gray-200 bg-white hover:border-indigo-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-gray-900">{task.title}</h3>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                          v{task.version}
                        </span>
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600">
                          {task.difficulty}
                        </span>
                      </div>
                    </div>
                    <p className="mt-1 text-sm text-gray-600">{task.description}</p>
                    <p className="mt-2 text-xs text-gray-500">
                      预期轮次上限：{task.maxRounds} · 推荐代理：{task.recommendedAgents.length} 人
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-6">
            <div>
              <h2 className="mb-3 text-sm font-semibold text-gray-700">2) 选择介入模式</h2>
              <div className="space-y-3">
                {modeOptions.map((mode) => {
                  const active = mode.id === selectedMode;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setSelectedMode(mode.id)}
                      className={`w-full rounded-xl border p-4 text-left transition ${
                        active
                          ? 'border-blue-400 bg-blue-50'
                          : 'border-gray-200 bg-white hover:border-blue-300'
                      }`}
                    >
                      <h3 className="font-semibold text-gray-900">{mode.title}</h3>
                      <p className="mt-1 text-sm text-gray-600">{mode.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
              <h3 className="text-sm font-semibold text-gray-700">实验预览</h3>
              <div className="mt-2 space-y-2 text-sm text-gray-600">
                <p>
                  任务：<span className="font-medium text-gray-800">{selectedTask?.title || '未选择'}</span>
                </p>
                <p>
                  模式：
                  <span className="ml-1 font-medium text-gray-800">
                    {modeOptions.find((item) => item.id === selectedMode)?.title}
                  </span>
                </p>
                <p>
                  交付物数量：
                  <span className="ml-1 font-medium text-gray-800">
                    {selectedTask?.expectedDeliverables.length || 0}
                  </span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStart}
              disabled={!selectedTaskId}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <PlayCircle size={18} />
              启动实验
            </button>
            {loadingTasks && <p className="text-xs text-gray-500">正在同步自定义 benchmark...</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
