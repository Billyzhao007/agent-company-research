import { useEffect, useMemo, useState } from 'react';
import type { UserInterventionType } from '../store';

interface InterventionOverlayProps {
  open: boolean;
  title: string;
  prompt: string;
  options: string[];
  timeoutSeconds?: number;
  interventionType: UserInterventionType;
  onSubmit: (response: string) => void;
  onSkip: () => void;
}

function labelByType(type: UserInterventionType) {
  if (type === 'periodic-checkpoint') return '阶段检查点';
  if (type === 'critical-decision') return '关键决策';
  if (type === 'copilot-prompt') return '副驾建议';
  if (type === 'agent-request') return '代理请求';
  return '手动介入';
}

export function InterventionOverlay(props: InterventionOverlayProps) {
  const {
    open,
    title,
    prompt,
    options,
    timeoutSeconds,
    interventionType,
    onSubmit,
    onSkip,
  } = props;
  const [input, setInput] = useState('');
  const [countdown, setCountdown] = useState(() => timeoutSeconds || 0);

  useEffect(() => {
    if (!open || !timeoutSeconds || countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((v) => v - 1), 1000);
    return () => clearTimeout(timer);
  }, [open, timeoutSeconds, countdown]);

  useEffect(() => {
    if (!open || !timeoutSeconds) return;
    if (countdown === 0) {
      onSkip();
    }
  }, [countdown, onSkip, open, timeoutSeconds]);

  const safeOptions = useMemo(
    () => (options.length ? options : ['继续当前方向', '请先总结再继续', '调整方案再推进']),
    [options]
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-gray-200 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">
              {labelByType(interventionType)}
            </span>
            <h3 className="mt-2 text-lg font-semibold text-gray-900">{title}</h3>
          </div>
          {timeoutSeconds ? (
            <span className="rounded-md bg-gray-100 px-2 py-1 text-xs text-gray-600">
              自动继续：{countdown}s
            </span>
          ) : null}
        </div>

        <p className="text-sm leading-6 text-gray-700">{prompt}</p>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {safeOptions.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => onSubmit(option)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50"
            >
              {option}
            </button>
          ))}
        </div>

        <div className="mt-4">
          <label className="mb-2 block text-xs font-medium text-gray-500">或输入自定义反馈</label>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="h-24 w-full rounded-lg border border-gray-300 p-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            placeholder="例如：优先保证正确性，先输出可执行计划，再补充细节。"
          />
        </div>

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onSkip}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-600 hover:bg-gray-100"
          >
            跳过并继续
          </button>
          <button
            type="button"
            disabled={!input.trim()}
            onClick={() => onSubmit(input.trim())}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            提交反馈
          </button>
        </div>
      </div>
    </div>
  );
}
