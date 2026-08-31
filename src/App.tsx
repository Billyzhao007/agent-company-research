import { useEffect } from 'react';
import { GanttPanel } from './components/GanttPanel';
import { ChatPanel } from './components/ChatPanel';
import { AgentPanel } from './components/AgentPanel';
import { SetupScreen } from './components/SetupScreen';
import { BenchmarkSetup } from './components/BenchmarkSetup';
import { BenchmarkAdmin } from './components/BenchmarkAdmin';
import { ResultsDashboard } from './components/ResultsDashboard';
import { useStore } from './store';
import { hydrateEvaluationFromDisk } from './experiment/sessionPersistence';

function App() {
  const appStage = useStore((state) => state.appStage);
  const hydrateEvaluation = useStore((state) => state.hydrateEvaluation);

  useEffect(() => {
    void hydrateEvaluationFromDisk().then(hydrateEvaluation);
  }, [hydrateEvaluation]);

  if (appStage === 'setup') {
    return <SetupScreen />;
  }

  if (appStage === 'benchmark-setup') {
    return <BenchmarkSetup />;
  }

  if (appStage === 'benchmark-admin') {
    return <BenchmarkAdmin />;
  }

  if (appStage === 'results') {
    return <ResultsDashboard />;
  }

  return (
    <div className="flex h-screen w-full bg-gray-100 overflow-hidden font-sans">
      <GanttPanel />
      <ChatPanel />
      <AgentPanel />
    </div>
  );
}

export default App;
