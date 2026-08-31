import { useState } from 'react';
import { useStore, type AgentPalette, type AgentPaletteSpec, generatePaletteSpecByRole } from '../store';
import { UserPlus, Settings } from 'lucide-react';

const paletteRows: Array<{
  key: keyof AgentPalette;
  railClass: string;
  thumbColor: string;
}> = [
  { key: 'formality', railClass: 'tone-rail-red', thumbColor: '#ef4444' },
  { key: 'sentiment', railClass: 'tone-rail-green', thumbColor: '#22c55e' },
  { key: 'complexity', railClass: 'tone-rail-blue', thumbColor: '#3b82f6' },
];

export const AgentPanel = () => {
  const { agents, addAgent, addTask, addMessage, updateAgent } = useStore();
  const [isCreating, setIsCreating] = useState(false);
  const [newAgent, setNewAgent] = useState({ name: '', role: '', preferences: '' });
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [editingAgent, setEditingAgent] = useState<{
    name: string;
    role: string;
    preferences: string;
    palette: AgentPalette;
    paletteSpec: AgentPaletteSpec;
  }>({
    name: '',
    role: '',
    preferences: '',
    palette: { formality: 50, sentiment: 50, complexity: 50 },
    paletteSpec: generatePaletteSpecByRole(''),
  });

  const handleCreate = () => {
    if (newAgent.name && newAgent.role) {
      addAgent({ ...newAgent, status: 'idle' });
      const createdAgent = useStore
        .getState()
        .agents.find((a) => a.name.trim().toLowerCase() === newAgent.name.trim().toLowerCase());
      addTask({
        title: `${newAgent.role} 初始协作`,
        agentId: createdAgent?.id || null,
        startDate: new Date(),
        endDate: new Date(Date.now() + 90 * 60 * 1000),
        status: 'todo',
        dependencies: [],
      });
      addMessage({
        senderId: 'system',
        text: `用户新增代理「${newAgent.name}（${newAgent.role}）」并加入任务协作。`,
        type: 'system',
      });
      setIsCreating(false);
      setNewAgent({ name: '', role: '', preferences: '' });
    }
  };

  const startEdit = (agentId: string) => {
    const target = agents.find((a) => a.id === agentId);
    if (!target) return;
    setIsCreating(false);
    setEditingAgentId(agentId);
    setEditingAgent({
      name: target.name,
      role: target.role,
      preferences: target.preferences,
      palette: target.palette,
      paletteSpec: target.paletteSpec,
    });
  };

  const cancelEdit = () => {
    setEditingAgentId(null);
    setEditingAgent({
      name: '',
      role: '',
      preferences: '',
      palette: { formality: 50, sentiment: 50, complexity: 50 },
      paletteSpec: generatePaletteSpecByRole(''),
    });
  };

  const saveEdit = () => {
    if (!editingAgentId) return;
    const target = agents.find((a) => a.id === editingAgentId);
    if (!target) return;
    if (!editingAgent.name.trim() || !editingAgent.role.trim()) return;

    updateAgent(editingAgentId, {
      name: editingAgent.name.trim(),
      role: editingAgent.role.trim(),
      preferences: editingAgent.preferences.trim(),
      palette: editingAgent.palette,
    });

    addMessage({
      senderId: 'system',
      text: `代理「${target.name}」已更新为「${editingAgent.name.trim()}（${editingAgent.role.trim()}）」。`,
      type: 'system',
    });
    cancelEdit();
  };

  const updateEditingPalette = (key: keyof AgentPalette, value: number) => {
    setEditingAgent((prev) => ({
      ...prev,
      palette: {
        ...prev.palette,
        [key]: Number(value),
      },
    }));
  };

  return (
    <div className="w-80 border-l border-gray-200 bg-white flex flex-col h-full">
      <div className="p-4 border-b border-gray-200 flex justify-between items-center">
        <h2 className="text-lg font-semibold text-gray-800">代理管理</h2>
        <button 
          onClick={() => {
            setEditingAgentId(null);
            setIsCreating(true);
          }}
          className="p-2 bg-blue-50 text-blue-600 rounded-md hover:bg-blue-100 transition-colors"
          title="创建新代理"
        >
          <UserPlus size={18} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {isCreating && (
          <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 space-y-3">
            <h3 className="font-medium text-sm text-gray-700">创建新代理</h3>
            <input 
              type="text" 
              placeholder="代理名称" 
              className="w-full text-sm p-2 border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
              value={newAgent.name}
              onChange={e => setNewAgent({...newAgent, name: e.target.value})}
            />
            <input 
              type="text" 
              placeholder="角色目标" 
              className="w-full text-sm p-2 border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
              value={newAgent.role}
              onChange={e => setNewAgent({...newAgent, role: e.target.value})}
            />
            <input 
              type="text" 
              placeholder="交互偏好" 
              className="w-full text-sm p-2 border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
              value={newAgent.preferences}
              onChange={e => setNewAgent({...newAgent, preferences: e.target.value})}
            />
            <div className="flex space-x-2">
              <button 
                onClick={handleCreate}
                disabled={!newAgent.name.trim() || !newAgent.role.trim()}
                className="flex-1 bg-blue-600 text-white text-sm py-1.5 rounded hover:bg-blue-700"
              >
                确认
              </button>
              <button 
                onClick={() => setIsCreating(false)}
                className="flex-1 bg-gray-200 text-gray-700 text-sm py-1.5 rounded hover:bg-gray-300"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {agents.map((agent) => {
          const isEditing = editingAgentId === agent.id;

          if (isEditing) {
            return (
              <div key={agent.id} className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm space-y-3">
                <h3 className="font-medium text-sm text-gray-800">编辑代理</h3>
                <input
                  type="text"
                  placeholder="代理名称"
                  className="w-full text-sm p-2 border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                  value={editingAgent.name}
                  onChange={(e) => setEditingAgent({ ...editingAgent, name: e.target.value })}
                />
                <input
                  type="text"
                  placeholder="角色目标"
                  className="w-full text-sm p-2 border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                  value={editingAgent.role}
                  onChange={(e) =>
                    setEditingAgent((prev) => {
                      const role = e.target.value;
                      return {
                        ...prev,
                        role,
                        paletteSpec: generatePaletteSpecByRole(role),
                      };
                    })
                  }
                />
                <input
                  type="text"
                  placeholder="交互偏好"
                  className="w-full text-sm p-2 border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-blue-500"
                  value={editingAgent.preferences}
                  onChange={(e) =>
                    setEditingAgent({ ...editingAgent, preferences: e.target.value })
                  }
                />
                <div className="pt-1 space-y-2">
                  <p className="text-[11px] font-medium text-gray-700">Tone picker</p>
                  {paletteRows.map((row) => (
                    <div key={row.key} className="tone-slider-shell">
                      <div className="flex justify-between gap-2">
                        <span className="tone-label-pill">{editingAgent.paletteSpec[row.key].left}</span>
                        <span className="tone-label-pill text-right">{editingAgent.paletteSpec[row.key].right}</span>
                      </div>
                      <div className="tone-slider-wrap mt-2">
                        <div className={`tone-slider-rail ${row.railClass}`} />
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={editingAgent.palette[row.key]}
                          onChange={(e) => updateEditingPalette(row.key, Number(e.target.value))}
                          className="tone-slider"
                          style={{ ['--tone-thumb' as string]: row.thumbColor }}
                          aria-label={`${editingAgent.paletteSpec[row.key].left} 到 ${editingAgent.paletteSpec[row.key].right}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex space-x-2">
                  <button
                    onClick={saveEdit}
                    disabled={!editingAgent.name.trim() || !editingAgent.role.trim()}
                    className="flex-1 bg-blue-600 text-white text-sm py-1.5 rounded hover:bg-blue-700 disabled:opacity-50"
                  >
                    保存
                  </button>
                  <button
                    onClick={cancelEdit}
                    className="flex-1 bg-gray-200 text-gray-700 text-sm py-1.5 rounded hover:bg-gray-300"
                  >
                    取消
                  </button>
                </div>
              </div>
            );
          }

          return (
            <div key={agent.id} className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm hover:shadow-md transition-shadow">
              <div className="flex justify-between items-start mb-2">
                <div>
                  <h3 className="font-medium text-gray-900">{agent.name}</h3>
                  <p className="text-xs text-gray-500">{agent.role}</p>
                </div>
                <button
                  className="text-gray-400 hover:text-gray-600"
                  title={`编辑 ${agent.name}`}
                  onClick={() => startEdit(agent.id)}
                >
                  <Settings size={16} />
                </button>
              </div>
              
              <div className="flex items-center space-x-2 mt-3 text-xs">
                <div className={`w-2 h-2 rounded-full ${
                  agent.status === 'idle' ? 'bg-gray-400' : 
                  agent.status === 'working' ? 'bg-green-500' : 'bg-yellow-500'
                }`} />
                <span className="text-gray-600 capitalize">
                  {agent.status === 'idle' ? '待命' : 
                  agent.status === 'working' ? '正在执行任务' : '等待确认'}
                </span>
              </div>
              <p className="mt-2 text-[11px] text-gray-500 truncate">{agent.preferences || '暂无交互偏好'}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
