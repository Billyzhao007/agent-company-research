import { useMemo } from 'react';
import { useStore } from '../store';
import { format, differenceInMinutes, addMinutes } from 'date-fns';
import { Play, Settings2, GitMerge } from 'lucide-react';

function interventionTypeLabel(type: string) {
  if (type === 'periodic-checkpoint') return '周期检查点';
  if (type === 'critical-decision') return '关键决策';
  if (type === 'copilot-prompt') return '副驾提示';
  if (type === 'agent-request') return '代理请求';
  return '手动介入';
}

export const GanttPanel = () => {
  const { tasks, agents, interventionTimeline, autoAssignTasks, rescheduleTasksWithCPM } = useStore();

  const sortedTasks = useMemo(
    () => [...tasks].sort((a, b) => a.startDate.getTime() - b.startDate.getTime()),
    [tasks]
  );

  const interventionDates = useMemo(
    () => interventionTimeline.map((item) => new Date(item.timestamp)),
    [interventionTimeline]
  );

  const { minDate, totalMinutes, markerMinutes } = useMemo(() => {
    const now = new Date();
    if (!sortedTasks.length && interventionDates.length === 0) {
      const start = new Date(now.getTime() - 2 * 60 * 60 * 1000);
      const end = new Date(now.getTime() + 8 * 60 * 60 * 1000);
      return {
        minDate: start,
        totalMinutes: Math.max(60, differenceInMinutes(end, start)),
        markerMinutes: 60,
      };
    }

    const timelineAnchors = [
      ...sortedTasks.flatMap((task) => [task.startDate, task.endDate]),
      ...interventionDates,
    ].sort((a, b) => a.getTime() - b.getTime());
    const earliest = timelineAnchors[0] || now;
    const latest = timelineAnchors[timelineAnchors.length - 1] || now;
    const min = new Date(earliest.getTime() - 30 * 60 * 1000);
    const max = new Date(latest.getTime() + 30 * 60 * 1000);
    const minutes = Math.max(60, differenceInMinutes(max, min));
    const marker = minutes > 8 * 60 ? 120 : 60;

    return {
      minDate: min,
      totalMinutes: minutes,
      markerMinutes: marker,
    };
  }, [interventionDates, sortedTasks]);

  const interventionMarkers = useMemo(
    () =>
      interventionTimeline.map((item) => {
        const markerTime = new Date(item.timestamp);
        const startOffset = Math.max(0, differenceInMinutes(markerTime, minDate));
        const left = Math.min(100, (startOffset / totalMinutes) * 100);
        return {
          ...item,
          markerTime,
          left,
        };
      }),
    [interventionTimeline, minDate, totalMinutes]
  );

  const getTaskStyle = (task: (typeof sortedTasks)[number]) => {
    const startOffset = Math.max(0, differenceInMinutes(task.startDate, minDate));
    const duration = Math.max(15, differenceInMinutes(task.endDate, task.startDate));
    const left = Math.min(100, (startOffset / totalMinutes) * 100);
    const width = Math.max(4, (duration / totalMinutes) * 100);

    return { left: `${left}%`, width: `${width}%` };
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'done':
        return 'bg-green-500';
      case 'in-progress':
        return 'bg-blue-500';
      default:
        return 'bg-gray-300';
    }
  };

  return (
    <div className="w-1/3 min-w-[400px] border-r border-gray-200 bg-white flex flex-col h-full">
      <div className="p-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
        <h2 className="text-lg font-semibold text-gray-800 flex items-center">
          <Settings2 className="mr-2" size={20} />
          任务进度与分配
        </h2>
        <div className="flex items-center space-x-2">
          {interventionTimeline.length > 0 && (
            <span
              className="px-2 py-1 rounded bg-amber-50 border border-amber-200 text-[11px] text-amber-700"
              title="本次会话用户介入次数"
            >
              用户介入 {interventionTimeline.length}
            </span>
          )}
          <button 
            onClick={autoAssignTasks}
            className="p-1.5 bg-white border border-gray-300 rounded shadow-sm hover:bg-gray-50 text-gray-700 text-xs flex items-center"
            title="自动分配任务"
          >
            <Play size={14} className="mr-1" /> 分配
          </button>
          <button 
            onClick={rescheduleTasksWithCPM}
            className="p-1.5 bg-indigo-50 border border-indigo-200 rounded shadow-sm hover:bg-indigo-100 text-indigo-700 text-xs flex items-center"
            title="CPM 关键路径调度"
          >
            <GitMerge size={14} className="mr-1" /> CPM
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        <div className="relative mt-4">
          {/* Timeline Header */}
          <div className="flex border-b border-gray-200 pb-2 mb-4 relative h-6">
            {Array.from({ length: Math.floor(totalMinutes / markerMinutes) + 1 }).map((_, i) => (
              <div
                key={i}
                className="absolute text-xs text-gray-400 transform -translate-x-1/2"
                style={{ left: `${(i * markerMinutes / totalMinutes) * 100}%` }}
              >
                {format(addMinutes(minDate, i * markerMinutes), 'HH:mm')}
              </div>
            ))}
            {interventionMarkers.map((marker) => (
              <div
                key={marker.id}
                className="absolute -translate-x-1/2 top-0 text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-1 py-0.5"
                style={{ left: `${marker.left}%` }}
                title={`用户介入：${interventionTypeLabel(marker.type)}（第${marker.round}轮）`}
              >
                介入
              </div>
            ))}
          </div>

          {/* Tasks */}
          <div className="space-y-6 relative">
            {/* Grid lines */}
            <div className="absolute inset-0 flex pointer-events-none">
              {Array.from({ length: Math.floor(totalMinutes / markerMinutes) + 1 }).map((_, i) => (
                <div key={i} className="flex-1 border-l border-gray-100 h-full" />
              ))}
            </div>
            <div className="absolute inset-0 pointer-events-none">
              {interventionMarkers.map((marker) => (
                <div
                  key={`line-${marker.id}`}
                  className="absolute inset-y-0"
                  style={{ left: `${marker.left}%` }}
                >
                  <div className="h-full border-l border-dashed border-amber-400" />
                  <div className="absolute -top-2 -translate-x-1/2 text-[10px] text-amber-700">
                    {format(marker.markerTime, 'HH:mm')}
                  </div>
                </div>
              ))}
            </div>

            {sortedTasks.map((task) => {
              const agent = agents.find(a => a.id === task.agentId);
              return (
                <div key={task.id} className="relative z-10">
                  <div className="flex justify-between items-end mb-1">
                    <span className="text-sm font-medium text-gray-700 truncate pr-2">{task.title}</span>
                    <span className="text-xs text-gray-500 shrink-0">
                      {agent ? agent.name : '未分配'} · {task.progress}%
                    </span>
                  </div>
                  <div className="h-8 bg-gray-100 rounded-md relative group overflow-hidden">
                    <div
                      className={`absolute h-full rounded-md shadow-sm flex items-center px-2 cursor-pointer transition-all hover:brightness-110 ${getStatusColor(task.status)}`}
                      style={getTaskStyle(task)}
                    >
                      <div
                        className="absolute inset-y-0 left-0 bg-white/20"
                        style={{ width: `${task.progress}%` }}
                      />
                      <span className="text-xs text-white font-medium truncate">
                        {task.status === 'done' ? '已完成' : task.status === 'in-progress' ? '进行中' : '待开始'} · {task.progress}%
                      </span>
                    </div>
                  </div>
                  <div className="mt-1 text-[11px] text-gray-400 flex justify-between">
                    <span>{format(task.startDate, 'HH:mm')} - {format(task.endDate, 'HH:mm')}</span>
                    <span>{task.dependencies.length > 0 ? `依赖 ${task.dependencies.length}` : '无依赖'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
