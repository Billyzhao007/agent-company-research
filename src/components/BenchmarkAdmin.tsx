import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, PlusCircle, Save, Trash2 } from 'lucide-react';
import type { BenchmarkCategory, BenchmarkTask, RubricItem } from '../store';
import { useStore } from '../store';
import { fetchCustomBenchmarkTasks, removeCustomBenchmarkTask, upsertCustomBenchmarkTask } from '../benchmark/api';
import { BENCHMARK_TASKS, getAllBenchmarkTasks, setRuntimeBenchmarkTasks } from '../benchmark/tasks';
import { getRubricForCategory } from '../benchmark/rubrics';

const CATEGORY_OPTIONS: Array<{ id: BenchmarkCategory; label: string }> = [
  { id: 'software-design', label: 'Software Design' },
  { id: 'creative-planning', label: 'Creative Planning' },
  { id: 'problem-solving', label: 'Problem Solving' },
];

function cloneTask(task: BenchmarkTask): BenchmarkTask {
  return {
    ...task,
    expectedDeliverables: [...task.expectedDeliverables],
    evaluationRubric: task.evaluationRubric.map((item) => ({
      ...item,
      scoringGuide: { ...item.scoringGuide },
    })),
    recommendedAgents: task.recommendedAgents.map((item) => ({ ...item })),
  };
}

function makeEmptyTask(): BenchmarkTask {
  return {
    id: '',
    version: 1,
    category: 'software-design',
    title: '',
    description: '',
    expectedDeliverables: [],
    evaluationRubric: getRubricForCategory('software-design'),
    difficulty: 'medium',
    recommendedAgents: [],
    maxRounds: 20,
  };
}

function normalizeRubricWeights(rubric: RubricItem[]) {
  const sum = rubric.reduce((acc, item) => acc + (Number(item.weight) || 0), 0);
  if (sum <= 0) {
    const fallback = rubric.length > 0 ? 1 / rubric.length : 0;
    return rubric.map((item) => ({ ...item, weight: Number(fallback.toFixed(4)) }));
  }
  return rubric.map((item) => ({
    ...item,
    weight: Number(((Number(item.weight) || 0) / sum).toFixed(4)),
  }));
}

export function BenchmarkAdmin() {
  const setAppStage = useStore((state) => state.setAppStage);
  const [customTasks, setCustomTasks] = useState<BenchmarkTask[]>([]);
  const [allTasks, setAllTasks] = useState<BenchmarkTask[]>(getAllBenchmarkTasks());
  const [selectedTaskId, setSelectedTaskId] = useState<string>('');
  const [formTask, setFormTask] = useState<BenchmarkTask>(makeEmptyTask());
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const baseTaskIds = useMemo(() => new Set(BENCHMARK_TASKS.map((task) => task.id)), []);
  const customTaskIds = useMemo(() => new Set(customTasks.map((task) => task.id)), [customTasks]);

  const loadTasks = async () => {
    setIsLoading(true);
    try {
      const custom = await fetchCustomBenchmarkTasks();
      setCustomTasks(custom);
      setRuntimeBenchmarkTasks(custom);
      const merged = getAllBenchmarkTasks();
      setAllTasks(merged);
      if (!selectedTaskId && merged.length > 0) {
        setSelectedTaskId(merged[0].id);
        setFormTask(cloneTask(merged[0]));
      } else if (selectedTaskId) {
        const selected = merged.find((task) => task.id === selectedTaskId);
        if (selected) {
          setFormTask(cloneTask(selected));
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误';
      alert(`加载 benchmark 任务失败：${message}`);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadTasks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const expectedDeliverablesText = useMemo(
    () => formTask.expectedDeliverables.join('\n'),
    [formTask.expectedDeliverables]
  );
  const rubricWeightSum = useMemo(
    () => formTask.evaluationRubric.reduce((sum, item) => sum + (Number(item.weight) || 0), 0),
    [formTask.evaluationRubric]
  );
  const isRubricWeightValid = Math.abs(rubricWeightSum - 1) < 0.001;
  const agentsText = useMemo(
    () =>
      formTask.recommendedAgents
        .map((agent) => `${agent.name}|${agent.role}|${agent.preferences}`)
        .join('\n'),
    [formTask.recommendedAgents]
  );

  const selectTask = (taskId: string) => {
    const next = allTasks.find((task) => task.id === taskId);
    if (!next) return;
    setSelectedTaskId(taskId);
    setFormTask(cloneTask(next));
  };

  const handleNewTask = () => {
    setSelectedTaskId('__new__');
    setFormTask(makeEmptyTask());
  };

  const handleSave = async () => {
    const normalizedId = formTask.id.trim();
    if (!normalizedId) {
      alert('请填写 task id');
      return;
    }
    if (!formTask.title.trim() || !formTask.description.trim()) {
      alert('请至少填写标题和描述');
      return;
    }
    if (!formTask.evaluationRubric.length) {
      alert('请至少配置一个 rubric 维度');
      return;
    }
    if (!isRubricWeightValid) {
      alert(`rubric 权重和当前为 ${rubricWeightSum.toFixed(4)}，请先归一化为 1`);
      return;
    }

    setIsSaving(true);
    try {
      const payload: BenchmarkTask = {
        ...formTask,
        id: normalizedId,
        title: formTask.title.trim(),
        description: formTask.description.trim(),
        expectedDeliverables: formTask.expectedDeliverables.map((item) => item.trim()).filter(Boolean),
        recommendedAgents: formTask.recommendedAgents
          .map((agent) => ({
            name: agent.name.trim(),
            role: agent.role.trim(),
            preferences: agent.preferences.trim(),
          }))
          .filter((agent) => agent.name.length > 0),
      };
      await upsertCustomBenchmarkTask(payload);
      await loadTasks();
      setSelectedTaskId(normalizedId);
      alert('保存成功');
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误';
      alert(`保存失败：${message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteOverride = async () => {
    if (!formTask.id.trim()) return;
    const ok = window.confirm('确认删除该任务的自定义版本？删除后若是系统任务会回退到默认版本。');
    if (!ok) return;
    setIsSaving(true);
    try {
      await removeCustomBenchmarkTask(formTask.id.trim());
      await loadTasks();
      const merged = getAllBenchmarkTasks();
      if (merged.length > 0) {
        setSelectedTaskId(merged[0].id);
        setFormTask(cloneTask(merged[0]));
      } else {
        handleNewTask();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误';
      alert(`删除失败：${message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleNormalizeWeights = () => {
    setFormTask((prev) => ({
      ...prev,
      evaluationRubric: normalizeRubricWeights(prev.evaluationRubric),
    }));
  };

  const handleResetRubric = () => {
    setFormTask((prev) => ({
      ...prev,
      evaluationRubric: getRubricForCategory(prev.category),
    }));
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-7xl rounded-2xl border border-gray-200 bg-white p-6 shadow-lg">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Benchmark 任务管理</h1>
            <p className="mt-1 text-sm text-gray-500">可新增任务或覆盖默认任务，数据保存在本地 JSON 文件。</p>
          </div>
          <button
            type="button"
            onClick={() => setAppStage('benchmark-setup')}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
          >
            <ArrowLeft size={16} />
            返回实验配置
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_1fr]">
          <div className="rounded-xl border border-gray-200 p-3">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold text-gray-700">任务列表</p>
              <button
                type="button"
                onClick={handleNewTask}
                className="inline-flex items-center gap-1 rounded-md border border-blue-300 bg-blue-50 px-2 py-1 text-xs text-blue-700 hover:bg-blue-100"
              >
                <PlusCircle size={14} />
                新建
              </button>
            </div>
            <div className="max-h-[640px] space-y-2 overflow-y-auto pr-1">
              {allTasks.map((task) => {
                const isSelected = selectedTaskId === task.id;
                const isCustom = customTaskIds.has(task.id);
                const isSystem = baseTaskIds.has(task.id);
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => selectTask(task.id)}
                    className={`w-full rounded-lg border p-3 text-left ${
                      isSelected ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200 hover:border-indigo-300'
                    }`}
                  >
                    <p className="text-sm font-medium text-gray-900">{task.title}</p>
                    <p className="mt-1 text-xs text-gray-500">{task.id}</p>
                    <p className="mt-1 text-[11px] text-gray-600">
                      v{task.version} · {isCustom && isSystem ? '覆盖系统任务' : isCustom ? '自定义任务' : '系统默认'}
                    </p>
                  </button>
                );
              })}
            </div>
            {isLoading && <p className="mt-2 text-xs text-gray-500">加载中...</p>}
          </div>

          <div className="space-y-4 rounded-xl border border-gray-200 p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="text-sm text-gray-700">
                Task ID
                <input
                  value={formTask.id}
                  onChange={(e) => setFormTask((prev) => ({ ...prev, id: e.target.value }))}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="text-sm text-gray-700">
                版本（自动维护）
                <input
                  value={String(formTask.version || 1)}
                  disabled
                  className="mt-1 w-full rounded-md border border-gray-200 bg-gray-100 px-3 py-2 text-sm text-gray-600"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="text-sm text-gray-700">
                分类
                <select
                  value={formTask.category}
                  onChange={(e) => {
                    const nextCategory = e.target.value as BenchmarkCategory;
                    setFormTask((prev) => ({
                      ...prev,
                      category: nextCategory,
                      evaluationRubric: getRubricForCategory(nextCategory),
                    }));
                  }}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                >
                  {CATEGORY_OPTIONS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block text-sm text-gray-700">
              标题
              <input
                value={formTask.title}
                onChange={(e) => setFormTask((prev) => ({ ...prev, title: e.target.value }))}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
            </label>

            <label className="block text-sm text-gray-700">
              描述
              <textarea
                value={formTask.description}
                onChange={(e) => setFormTask((prev) => ({ ...prev, description: e.target.value }))}
                rows={4}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <label className="text-sm text-gray-700">
                难度
                <select
                  value={formTask.difficulty}
                  onChange={(e) =>
                    setFormTask((prev) => ({
                      ...prev,
                      difficulty: e.target.value as BenchmarkTask['difficulty'],
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                >
                  <option value="easy">easy</option>
                  <option value="medium">medium</option>
                  <option value="hard">hard</option>
                </select>
              </label>
              <label className="text-sm text-gray-700">
                最大轮次
                <input
                  type="number"
                  min={1}
                  value={formTask.maxRounds}
                  onChange={(e) =>
                    setFormTask((prev) => ({
                      ...prev,
                      maxRounds: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
                />
              </label>
            </div>

            <label className="block text-sm text-gray-700">
              预期交付物（每行一项）
              <textarea
                value={expectedDeliverablesText}
                onChange={(e) =>
                  setFormTask((prev) => ({
                    ...prev,
                    expectedDeliverables: e.target.value
                      .split('\n')
                      .map((item) => item.trim())
                      .filter(Boolean),
                  }))
                }
                rows={4}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
            </label>

            <label className="block text-sm text-gray-700">
              推荐代理（每行：name|role|preferences）
              <textarea
                value={agentsText}
                onChange={(e) =>
                  setFormTask((prev) => ({
                    ...prev,
                    recommendedAgents: e.target.value
                      .split('\n')
                      .map((line) => line.trim())
                      .filter(Boolean)
                      .map((line) => {
                        const [name = '', role = '', preferences = ''] = line.split('|');
                        return {
                          name: name.trim(),
                          role: role.trim(),
                          preferences: preferences.trim(),
                        };
                      }),
                  }))
                }
                rows={5}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
              />
            </label>

            <div className="rounded-lg border border-gray-200 p-3">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-semibold text-gray-700">评分 Rubric</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetRubric}
                    className="rounded border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-100"
                  >
                    按分类重置
                  </button>
                  <button
                    type="button"
                    onClick={handleNormalizeWeights}
                    className="rounded border border-blue-300 bg-blue-50 px-2 py-1 text-xs text-blue-700 hover:bg-blue-100"
                  >
                    权重归一化
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFormTask((prev) => ({
                        ...prev,
                        evaluationRubric: [
                          ...prev.evaluationRubric,
                          {
                            dimension: `维度${prev.evaluationRubric.length + 1}`,
                            weight: 0.1,
                            description: '',
                            scoringGuide: { 1: '', 3: '', 5: '' },
                          },
                        ],
                      }))
                    }
                    className="rounded border border-green-300 bg-green-50 px-2 py-1 text-xs text-green-700 hover:bg-green-100"
                  >
                    新增维度
                  </button>
                </div>
              </div>

              <p className={`mb-2 text-xs ${isRubricWeightValid ? 'text-green-700' : 'text-amber-700'}`}>
                权重和：{rubricWeightSum.toFixed(4)} {isRubricWeightValid ? '(已满足=1)' : '(需归一化到 1)'}
              </p>

              <div className="space-y-3">
                {formTask.evaluationRubric.map((item, idx) => (
                  <div key={`${idx}-${item.dimension}`} className="rounded border border-gray-200 p-3">
                    <div className="mb-2 grid grid-cols-1 gap-2 md:grid-cols-[1fr_120px_auto]">
                      <input
                        value={item.dimension}
                        onChange={(e) =>
                          setFormTask((prev) => ({
                            ...prev,
                            evaluationRubric: prev.evaluationRubric.map((rubricItem, rubricIndex) =>
                              rubricIndex === idx
                                ? { ...rubricItem, dimension: e.target.value }
                                : rubricItem
                            ),
                          }))
                        }
                        placeholder="维度名"
                        className="rounded border border-gray-300 px-2 py-1 text-sm"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={item.weight}
                        onChange={(e) =>
                          setFormTask((prev) => ({
                            ...prev,
                            evaluationRubric: prev.evaluationRubric.map((rubricItem, rubricIndex) =>
                              rubricIndex === idx
                                ? { ...rubricItem, weight: Math.max(0, Number(e.target.value) || 0) }
                                : rubricItem
                            ),
                          }))
                        }
                        className="rounded border border-gray-300 px-2 py-1 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormTask((prev) => ({
                            ...prev,
                            evaluationRubric: prev.evaluationRubric.filter((_, rubricIndex) => rubricIndex !== idx),
                          }))
                        }
                        className="rounded border border-red-300 bg-red-50 px-2 py-1 text-xs text-red-700 hover:bg-red-100"
                      >
                        删除
                      </button>
                    </div>
                    <textarea
                      value={item.description}
                      onChange={(e) =>
                        setFormTask((prev) => ({
                          ...prev,
                          evaluationRubric: prev.evaluationRubric.map((rubricItem, rubricIndex) =>
                            rubricIndex === idx
                              ? { ...rubricItem, description: e.target.value }
                              : rubricItem
                          ),
                        }))
                      }
                      rows={2}
                      placeholder="维度说明"
                      className="mb-2 w-full rounded border border-gray-300 px-2 py-1 text-sm"
                    />
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                      <input
                        value={item.scoringGuide[1]}
                        onChange={(e) =>
                          setFormTask((prev) => ({
                            ...prev,
                            evaluationRubric: prev.evaluationRubric.map((rubricItem, rubricIndex) =>
                              rubricIndex === idx
                                ? {
                                    ...rubricItem,
                                    scoringGuide: { ...rubricItem.scoringGuide, 1: e.target.value },
                                  }
                                : rubricItem
                            ),
                          }))
                        }
                        placeholder="1分描述"
                        className="rounded border border-gray-300 px-2 py-1 text-sm"
                      />
                      <input
                        value={item.scoringGuide[3]}
                        onChange={(e) =>
                          setFormTask((prev) => ({
                            ...prev,
                            evaluationRubric: prev.evaluationRubric.map((rubricItem, rubricIndex) =>
                              rubricIndex === idx
                                ? {
                                    ...rubricItem,
                                    scoringGuide: { ...rubricItem.scoringGuide, 3: e.target.value },
                                  }
                                : rubricItem
                            ),
                          }))
                        }
                        placeholder="3分描述"
                        className="rounded border border-gray-300 px-2 py-1 text-sm"
                      />
                      <input
                        value={item.scoringGuide[5]}
                        onChange={(e) =>
                          setFormTask((prev) => ({
                            ...prev,
                            evaluationRubric: prev.evaluationRubric.map((rubricItem, rubricIndex) =>
                              rubricIndex === idx
                                ? {
                                    ...rubricItem,
                                    scoringGuide: { ...rubricItem.scoringGuide, 5: e.target.value },
                                  }
                                : rubricItem
                            ),
                          }))
                        }
                        placeholder="5分描述"
                        className="rounded border border-gray-300 px-2 py-1 text-sm"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={isSaving}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                <Save size={14} />
                保存
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteOverride()}
                disabled={isSaving || !customTaskIds.has(formTask.id)}
                className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <Trash2 size={14} />
                删除自定义版本
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

