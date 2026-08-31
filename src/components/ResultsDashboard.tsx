import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { BarChart3, ArrowLeft, Download, Upload } from 'lucide-react';
import { createEvaluationArchive, useStore } from '../store';
import { getBenchmarkTaskById } from '../benchmark/tasks';

function average(values: number[]) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function escapeCsvCell(value: unknown) {
  const text = String(value ?? '');
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function downloadFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ResultsDashboard() {
  const { setAppStage, evaluation, replaceEvaluationData } = useStore();
  const sessionLogs = evaluation.sessionLogs;
  const userScores = evaluation.userScores;
  const importInputRef = useRef<HTMLInputElement>(null);
  const [selectedTaskFilter, setSelectedTaskFilter] = useState('all');
  const [selectedModeFilter, setSelectedModeFilter] = useState('all');
  const userScoreBySession = useMemo(
    () => new Map(userScores.map((item) => [item.sessionId, item])),
    [userScores]
  );

  const getTaskVersion = (log: (typeof sessionLogs)[number]) =>
    log.experimentSnapshot?.task.version ?? getBenchmarkTaskById(log.taskId)?.version ?? 1;
  const getTaskTitle = (log: (typeof sessionLogs)[number]) =>
    log.experimentSnapshot?.task.title || getBenchmarkTaskById(log.taskId)?.title || log.taskId;

  const groupedByScenario = useMemo(() => {
    return sessionLogs.reduce<Record<string, typeof sessionLogs>>((acc, log) => {
      const version = getTaskVersion(log);
      const key = `${log.taskId}::v${version}::${log.interventionMode}`;
      if (!acc[key]) acc[key] = [];
      acc[key].push(log);
      return acc;
    }, {});
  }, [sessionLogs]);

  const versionComparisons = useMemo(() => {
    const grouped = sessionLogs.reduce<
      Record<string, { taskId: string; taskTitle: string; mode: string; byVersion: Record<number, typeof sessionLogs> }>
    >((acc, log) => {
      const key = `${log.taskId}::${log.interventionMode}`;
      if (!acc[key]) {
        acc[key] = {
          taskId: log.taskId,
          taskTitle: getTaskTitle(log),
          mode: log.interventionMode,
          byVersion: {},
        };
      }
      const version = getTaskVersion(log);
      if (!acc[key].byVersion[version]) {
        acc[key].byVersion[version] = [];
      }
      acc[key].byVersion[version].push(log);
      return acc;
    }, {});

    return Object.values(grouped)
      .map((group) => {
        const points = Object.entries(group.byVersion)
          .map(([version, logs]) => {
            const avgCorrectness = average(logs.map((log) => log.autoMetrics.correctness));
            const avgActionability = average(logs.map((log) => log.autoMetrics.actionability));
            const avgSatisfaction = average(
              logs.map((log) => {
                const score = log.userScores[0] || userScoreBySession.get(log.sessionId);
                return score?.overallSatisfaction ?? 0;
              })
            );
            return {
              version: Number(version),
              sampleCount: logs.length,
              avgCorrectness,
              avgActionability,
              avgSatisfaction,
            };
          })
          .sort((a, b) => a.version - b.version)
          .map((point, index, arr) => {
            const prev = arr[index - 1];
            return {
              ...point,
              correctnessDelta: prev ? point.avgCorrectness - prev.avgCorrectness : null,
              actionabilityDelta: prev ? point.avgActionability - prev.avgActionability : null,
            };
          });
        return {
          ...group,
          points,
        };
      })
      .sort((a, b) => a.taskTitle.localeCompare(b.taskTitle));
  }, [sessionLogs, userScoreBySession]);

  const comparisonTaskOptions = useMemo(() => {
    const seen = new Map<string, string>();
    versionComparisons.forEach((item) => {
      if (!seen.has(item.taskId)) {
        seen.set(item.taskId, item.taskTitle);
      }
    });
    return Array.from(seen.entries())
      .map(([taskId, taskTitle]) => ({ taskId, taskTitle }))
      .sort((a, b) => a.taskTitle.localeCompare(b.taskTitle));
  }, [versionComparisons]);

  const comparisonModeOptions = useMemo(() => {
    return Array.from(new Set(versionComparisons.map((item) => item.mode))).sort();
  }, [versionComparisons]);

  const filteredVersionComparisons = useMemo(() => {
    return versionComparisons.filter((item) => {
      if (selectedTaskFilter !== 'all' && item.taskId !== selectedTaskFilter) return false;
      if (selectedModeFilter !== 'all' && item.mode !== selectedModeFilter) return false;
      return true;
    });
  }, [selectedModeFilter, selectedTaskFilter, versionComparisons]);

  const handleExportJson = () => {
    const archive = createEvaluationArchive(evaluation);
    downloadFile(
      JSON.stringify(archive, null, 2),
      `benchmark-results-${Date.now()}.json`,
      'application/json;charset=utf-8'
    );
  };

  const handleExportCsv = () => {
    const headers = [
      'sessionId',
      'taskId',
      'taskTitle',
      'taskVersion',
      'interventionMode',
      'totalRounds',
      'totalTokens',
      'timeToCompletion',
      'userInterventionCount',
      'correctness',
      'actionability',
      'overallSatisfaction',
      'feedback',
    ];
    const rows = sessionLogs.map((log) => {
      const fallbackTask = getBenchmarkTaskById(log.taskId);
      const taskTitle = log.experimentSnapshot?.task.title || fallbackTask?.title || log.taskId;
      const taskVersion = log.experimentSnapshot?.task.version || fallbackTask?.version || 1;
      const score = log.userScores[0] || userScoreBySession.get(log.sessionId);
      return [
        log.sessionId,
        log.taskId,
        taskTitle,
        taskVersion,
        log.interventionMode,
        log.autoMetrics.totalRounds,
        log.autoMetrics.totalTokens,
        log.autoMetrics.timeToCompletion,
        log.autoMetrics.userInterventionCount,
        log.autoMetrics.correctness,
        log.autoMetrics.actionability,
        score?.overallSatisfaction ?? '',
        score?.feedback ?? '',
      ].map(escapeCsvCell);
    });

    const csv = [headers.map(escapeCsvCell).join(','), ...rows.map((row) => row.join(','))].join('\n');
    downloadFile(csv, `benchmark-results-${Date.now()}.csv`, 'text/csv;charset=utf-8');
  };

  const handleImportJson = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      replaceEvaluationData(parsed);
      alert('实验数据导入成功，已写入本地存储。');
    } catch (error) {
      const message = error instanceof Error ? error.message : '未知错误';
      alert(`导入失败：${message}`);
    } finally {
      event.target.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-6">
      <div className="mx-auto max-w-6xl rounded-2xl border border-gray-200 bg-white p-6 shadow-lg">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-gray-900">
              <BarChart3 className="text-indigo-600" size={24} />
              Benchmark Results Dashboard
            </h1>
            <p className="mt-1 text-sm text-gray-500">查看不同介入模式下的实验结果对比。</p>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={importInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(event) => {
                void handleImportJson(event);
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
            >
              <Upload size={16} />
              导入 JSON
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
            >
              <Download size={16} />
              导出 JSON
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
            >
              <Download size={16} />
              导出 CSV
            </button>
            <button
              type="button"
              onClick={() => setAppStage('benchmark-setup')}
              className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-100"
            >
              <ArrowLeft size={16} />
              返回实验配置
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <p className="text-xs text-gray-500">实验会话数</p>
            <p className="mt-1 text-2xl font-semibold text-gray-900">{sessionLogs.length}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <p className="text-xs text-gray-500">用户评分数</p>
            <p className="mt-1 text-2xl font-semibold text-gray-900">{userScores.length}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
            <p className="text-xs text-gray-500">平均满意度</p>
            <p className="mt-1 text-2xl font-semibold text-gray-900">
              {average(userScores.map((item) => item.overallSatisfaction)).toFixed(2)}
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {Object.entries(groupedByScenario).map(([scenarioKey, logs]) => {
            const [taskId, versionTag, mode] = scenarioKey.split('::');
            const task = getBenchmarkTaskById(taskId);
            const avgCorrectness = average(logs.map((item) => item.autoMetrics.correctness));
            const avgActionability = average(logs.map((item) => item.autoMetrics.actionability));
            const avgInterventionCount = average(
              logs.map((item) => item.autoMetrics.userInterventionCount)
            );
            return (
              <div key={scenarioKey} className="rounded-xl border border-gray-200 p-4">
                <h3 className="text-sm font-semibold text-gray-900">
                  {(task?.title || taskId) + ` · ${versionTag} · ${mode}`}
                </h3>
                <div className="mt-2 grid grid-cols-1 gap-2 text-sm text-gray-600 md:grid-cols-4">
                  <p>样本数：{logs.length}</p>
                  <p>正确性均分：{avgCorrectness.toFixed(2)}</p>
                  <p>可执行性均分：{avgActionability.toFixed(2)}</p>
                  <p>平均介入次数：{avgInterventionCount.toFixed(2)}</p>
                </div>
              </div>
            );
          })}
        </div>

        {versionComparisons.length > 0 && (
          <div className="mt-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-gray-900">版本对比视图（同任务同模式）</h2>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <select
                  value={selectedTaskFilter}
                  onChange={(event) => setSelectedTaskFilter(event.target.value)}
                  className="rounded border border-gray-300 px-2 py-1 text-gray-700"
                >
                  <option value="all">全部任务</option>
                  {comparisonTaskOptions.map((option) => (
                    <option key={option.taskId} value={option.taskId}>
                      {option.taskTitle}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedModeFilter}
                  onChange={(event) => setSelectedModeFilter(event.target.value)}
                  className="rounded border border-gray-300 px-2 py-1 text-gray-700"
                >
                  <option value="all">全部模式</option>
                  {comparisonModeOptions.map((mode) => (
                    <option key={mode} value={mode}>
                      {mode}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {filteredVersionComparisons.length === 0 && (
              <div className="rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500">
                当前筛选条件下暂无版本对比数据。
              </div>
            )}
            {filteredVersionComparisons.map((group) => (
              <div key={`${group.taskId}-${group.mode}`} className="rounded-xl border border-gray-200 p-4">
                <h3 className="text-sm font-semibold text-gray-900">
                  {group.taskTitle} · {group.mode}
                </h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="min-w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-gray-200 text-left text-gray-500">
                        <th className="px-2 py-1 font-medium">Version</th>
                        <th className="px-2 py-1 font-medium">样本数</th>
                        <th className="px-2 py-1 font-medium">Correctness</th>
                        <th className="px-2 py-1 font-medium">Actionability</th>
                        <th className="px-2 py-1 font-medium">Satisfaction</th>
                        <th className="px-2 py-1 font-medium">Δ Correctness</th>
                        <th className="px-2 py-1 font-medium">Δ Actionability</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.points.map((point) => (
                        <tr key={point.version} className="border-b border-gray-100 text-gray-700">
                          <td className="px-2 py-1">v{point.version}</td>
                          <td className="px-2 py-1">{point.sampleCount}</td>
                          <td className="px-2 py-1">{point.avgCorrectness.toFixed(2)}</td>
                          <td className="px-2 py-1">{point.avgActionability.toFixed(2)}</td>
                          <td className="px-2 py-1">{point.avgSatisfaction.toFixed(2)}</td>
                          <td
                            className={`px-2 py-1 ${
                              point.correctnessDelta == null
                                ? 'text-gray-400'
                                : point.correctnessDelta >= 0
                                  ? 'text-green-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {point.correctnessDelta == null ? '-' : point.correctnessDelta.toFixed(2)}
                          </td>
                          <td
                            className={`px-2 py-1 ${
                              point.actionabilityDelta == null
                                ? 'text-gray-400'
                                : point.actionabilityDelta >= 0
                                  ? 'text-green-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {point.actionabilityDelta == null ? '-' : point.actionabilityDelta.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-left text-gray-500">
                <th className="px-3 py-2 font-medium">Session</th>
                <th className="px-3 py-2 font-medium">Task</th>
                <th className="px-3 py-2 font-medium">Version</th>
                <th className="px-3 py-2 font-medium">Mode</th>
                <th className="px-3 py-2 font-medium">Rounds</th>
                <th className="px-3 py-2 font-medium">Correctness</th>
                <th className="px-3 py-2 font-medium">Actionability</th>
                <th className="px-3 py-2 font-medium">UserScore</th>
              </tr>
            </thead>
            <tbody>
              {sessionLogs.map((log) => {
                const task = getBenchmarkTaskById(log.taskId);
                const score = log.userScores[0]?.overallSatisfaction ?? 0;
                const taskTitle = log.experimentSnapshot?.task.title || task?.title || log.taskId;
                const taskVersion = log.experimentSnapshot?.task.version || task?.version || 1;
                return (
                  <tr key={log.sessionId} className="border-b border-gray-100 text-gray-700">
                    <td className="px-3 py-2">{log.sessionId}</td>
                    <td className="px-3 py-2">{taskTitle}</td>
                    <td className="px-3 py-2">v{taskVersion}</td>
                    <td className="px-3 py-2">{log.interventionMode}</td>
                    <td className="px-3 py-2">{log.autoMetrics.totalRounds}</td>
                    <td className="px-3 py-2">{log.autoMetrics.correctness}</td>
                    <td className="px-3 py-2">{log.autoMetrics.actionability}</td>
                    <td className="px-3 py-2">{score || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
