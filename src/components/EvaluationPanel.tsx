import { useMemo, useState } from 'react';
import type { InterventionMode, RubricItem, UserScore } from '../store';

interface EvaluationPanelProps {
  open: boolean;
  sessionId: string;
  mode: InterventionMode;
  rubric: RubricItem[];
  onClose: () => void;
  onSubmit: (score: UserScore) => void;
}

function RatingRow(props: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const { label, value, onChange } = props;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm text-gray-700">{label}</span>
        <span className="text-sm font-medium text-gray-900">{value}</span>
      </div>
      <input
        type="range"
        min={1}
        max={5}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </div>
  );
}

export function EvaluationPanel(props: EvaluationPanelProps) {
  const { open, sessionId, mode, rubric, onClose, onSubmit } = props;
  const [overallSatisfaction, setOverallSatisfaction] = useState(4);
  const [interventionHelpfulness, setInterventionHelpfulness] = useState(4);
  const [timingAppropriateness, setTimingAppropriateness] = useState(4);
  const [desiredInterventionLevel, setDesiredInterventionLevel] = useState(3);
  const [feedback, setFeedback] = useState('');
  const [dimensionScores, setDimensionScores] = useState<Record<string, number>>(() =>
    rubric.reduce<Record<string, number>>((acc, item) => {
      acc[item.dimension] = 4;
      return acc;
    }, {})
  );

  const needsTimingScore = useMemo(
    () => mode === 'periodic' || mode === 'critical' || mode === 'copilot',
    [mode]
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <h3 className="text-xl font-semibold text-gray-900">实验评分</h3>
        <p className="mt-1 text-sm text-gray-500">请为本轮 multi-agent 协作结果打分。</p>

        <div className="mt-6 space-y-4">
          <RatingRow
            label="总体满意度"
            value={overallSatisfaction}
            onChange={setOverallSatisfaction}
          />
          <RatingRow
            label="我的介入是否有帮助"
            value={interventionHelpfulness}
            onChange={setInterventionHelpfulness}
          />
          {needsTimingScore ? (
            <RatingRow
              label="系统请求介入时机是否合适"
              value={timingAppropriateness}
              onChange={setTimingAppropriateness}
            />
          ) : null}
          <RatingRow
            label="我希望后续介入频率（1=更少，5=更多）"
            value={desiredInterventionLevel}
            onChange={setDesiredInterventionLevel}
          />
        </div>

        <div className="mt-6 rounded-xl border border-gray-200 p-4">
          <h4 className="text-sm font-semibold text-gray-700">Rubric 维度评分</h4>
          <div className="mt-3 space-y-4">
            {rubric.map((item) => (
              <RatingRow
                key={item.dimension}
                label={item.dimension}
                value={dimensionScores[item.dimension] || 3}
                onChange={(value) =>
                  setDimensionScores((prev) => ({
                    ...prev,
                    [item.dimension]: value,
                  }))
                }
              />
            ))}
          </div>
        </div>

        <div className="mt-6">
          <label className="mb-2 block text-sm font-medium text-gray-700">文字反馈</label>
          <textarea
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            className="h-28 w-full rounded-lg border border-gray-300 p-3 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            placeholder="补充你认为最有价值/最需要改进的点。"
          />
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-600 hover:bg-gray-100"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() =>
              onSubmit({
                sessionId,
                overallSatisfaction,
                interventionHelpfulness,
                timingAppropriateness: needsTimingScore ? timingAppropriateness : undefined,
                desiredInterventionLevel,
                dimensionScores,
                feedback: feedback.trim(),
                createdAt: Date.now(),
              })
            }
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            提交评分
          </button>
        </div>
      </div>
    </div>
  );
}
