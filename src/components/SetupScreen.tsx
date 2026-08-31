import { useState, useEffect, useMemo } from 'react';
import { useStore } from '../store';
import { Bot, CheckCircle2, Loader2, ArrowRight, AlertCircle, UserPlus } from 'lucide-react';

interface AgentOption {
  name: string;
  role: string;
  preferences: string;
}

export const SetupScreen = () => {
  const { setAppStage, setMainTask, setAgents, addMessage, initializeTasksForAgents } = useStore();
  const [taskInput, setTaskInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [recommendedAgents, setRecommendedAgents] = useState<AgentOption[]>([]);
  const [customAgents, setCustomAgents] = useState<AgentOption[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newAgent, setNewAgent] = useState<AgentOption>({ name: '', role: '', preferences: '' });

  const displayAgents = useMemo(
    () => [...recommendedAgents, ...customAgents],
    [recommendedAgents, customAgents]
  );

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.ok)
      .then(setApiOk)
      .catch(() => setApiOk(false));
  }, []);

  const handleAnalyze = async () => {
    if (!taskInput.trim()) return;
    setIsAnalyzing(true);

    try {
      const response = await fetch('/api/recommend-agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task: taskInput })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const detail = [data.detail, data.error].filter(Boolean).join(' — ') || response.statusText;
        const hint = response.status === 404
          ? '\n\n请用项目根目录执行：npm run dev（会同时启动前端和 API），不要单独运行 vite。'
          : '\n\n若刚更新过代码，请重新执行 npm run dev。';
        alert(`分析任务失败：${detail}${hint}`);
        return;
      }

      const agents = Array.isArray(data) ? data : data.agents || [];
      setRecommendedAgents(agents);
      setCustomAgents([]);
      setSelectedIndices(new Set(agents.map((_: unknown, i: number) => i)));
    } catch (error) {
      console.error(error);
      const message = error instanceof Error ? error.message : '网络或服务异常';
      alert(`分析任务失败：${message}。请用项目根目录执行 npm run dev 启动。`);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const toggleAgent = (index: number) => {
    const next = new Set(selectedIndices);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    setSelectedIndices(next);
  };

  const handleAddCustom = () => {
    const name = newAgent.name.trim();
    if (!name) return;
    setCustomAgents((prev) => [...prev, { name, role: newAgent.role.trim(), preferences: newAgent.preferences.trim() }]);
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      next.add(displayAgents.length); // index of the new agent
      return next;
    });
    setNewAgent({ name: '', role: '', preferences: '' });
    setShowAddForm(false);
  };

  const handleStart = () => {
    const finalAgents = displayAgents
      .filter((_, i) => selectedIndices.has(i))
      .map((agent, i) => ({
        id: `agent-${Date.now()}-${i}`,
        name: agent.name,
        role: agent.role || '',
        preferences: agent.preferences || '',
        status: 'idle' as const
      }));

    setMainTask(taskInput);
    setAgents(finalAgents);
    initializeTasksForAgents(finalAgents);

    addMessage({
      senderId: 'system',
      text: `新任务已创建：${taskInput}。已分配 ${finalAgents.length} 个代理。`,
      type: 'system'
    });

    setAppStage('dashboard');
  };

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
      <div className="bg-white rounded-2xl shadow-xl max-w-3xl w-full p-8">
        {apiOk === false && (
          <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
            <AlertCircle className="text-amber-600 flex-shrink-0 mt-0.5" size={20} />
            <div className="text-sm text-amber-800">
              <p className="font-medium">未检测到 API 服务</p>
              <p className="mt-1">请在 <code className="bg-amber-100 px-1 rounded">multi-agent-system</code> 目录下执行 <code className="bg-amber-100 px-1 rounded">npm run dev</code>（会同时启动 API 与前端），并完成终端中的 Azure 配置或设置 .env。</p>
            </div>
          </div>
        )}
        <div className="text-center mb-10">
          <div className="mb-4 flex justify-end">
            <button
              type="button"
              onClick={() => setAppStage('benchmark-setup')}
              className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
            >
              进入 Benchmark 研究模式
            </button>
          </div>
          <div className="bg-blue-100 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
            <Bot className="text-blue-600" size={32} />
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">配置多代理协作任务</h1>
          <p className="text-gray-500">描述您想要完成的任务，AI 将为您推荐最合适的代理团队。</p>
        </div>

        <div className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              任务描述
            </label>
            <textarea
              value={taskInput}
              onChange={(e) => setTaskInput(e.target.value)}
              placeholder="例如：开发一个包含用户认证、商品展示和购物车的电商网站..."
              className="w-full h-32 p-4 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-none transition-shadow"
              disabled={isAnalyzing}
            />
          </div>

          {recommendedAgents.length === 0 ? (
            <button
              onClick={handleAnalyze}
              disabled={!taskInput.trim() || isAnalyzing}
              className="w-full py-4 bg-blue-600 text-white rounded-xl font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="animate-spin mr-2" size={20} />
                  正在分析任务并推荐代理...
                </>
              ) : (
                '分析任务'
              )}
            </button>
          ) : (
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-medium text-gray-900">代理团队</h3>
                  <button
                    type="button"
                    onClick={() => setShowAddForm((v) => !v)}
                    className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                  >
                    <UserPlus size={18} />
                    {showAddForm ? '取消' : '添加新代理'}
                  </button>
                </div>
                {showAddForm && (
                  <div className="mb-4 p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">名称</label>
                      <input
                        value={newAgent.name}
                        onChange={(e) => setNewAgent((a) => ({ ...a, name: e.target.value }))}
                        placeholder="例如：Alex"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">角色</label>
                      <input
                        value={newAgent.role}
                        onChange={(e) => setNewAgent((a) => ({ ...a, role: e.target.value }))}
                        placeholder="例如：产品经理"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">偏好/专长</label>
                      <input
                        value={newAgent.preferences}
                        onChange={(e) => setNewAgent((a) => ({ ...a, preferences: e.target.value }))}
                        placeholder="可选"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleAddCustom}
                        disabled={!newAgent.name.trim()}
                        className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50"
                      >
                        添加
                      </button>
                      <button
                        type="button"
                        onClick={() => { setShowAddForm(false); setNewAgent({ name: '', role: '', preferences: '' }); }}
                        className="px-4 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-100"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {displayAgents.map((agent, i) => {
                    const isSelected = selectedIndices.has(i);
                    const isCustom = i >= recommendedAgents.length;
                    return (
                      <div
                        key={i}
                        onClick={() => toggleAgent(i)}
                        className={`p-4 rounded-xl border-2 cursor-pointer transition-all ${
                          isSelected
                            ? 'border-blue-500 bg-blue-50'
                            : 'border-gray-200 hover:border-blue-300'
                        }`}
                      >
                        <div className="flex justify-between items-start mb-2">
                          <div>
                            <h4 className="font-semibold text-gray-900">{agent.name}</h4>
                            <p className="text-sm text-blue-600 font-medium">{agent.role || '—'}</p>
                            {isCustom && (
                              <span className="inline-block mt-1 text-xs text-gray-500 bg-gray-200 px-2 py-0.5 rounded">自定义</span>
                            )}
                          </div>
                          <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${
                            isSelected ? 'bg-blue-500 text-white' : 'border-2 border-gray-300'
                          }`}>
                            {isSelected && <CheckCircle2 size={16} />}
                          </div>
                        </div>
                        <p className="text-sm text-gray-600 mt-2 line-clamp-2">{agent.preferences || '—'}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                onClick={handleStart}
                disabled={selectedIndices.size === 0}
                className="w-full py-4 bg-green-600 text-white rounded-xl font-medium hover:bg-green-700 disabled:opacity-50 transition-colors flex items-center justify-center"
              >
                开始协作 <ArrowRight className="ml-2" size={20} />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
