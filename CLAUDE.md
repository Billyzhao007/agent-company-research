# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Start both backend (port 3001) and frontend (port 5173) concurrently
npm run build        # TypeScript check + Vite production build
npm run lint         # ESLint
npm run preview      # Preview production build
npm run dev:clean-ports  # Kill processes on ports 3001/5173, then start dev
```

No test suite exists yet (Playwright is installed but no tests are written).

## Environment Setup

Copy `.env` with Azure OpenAI credentials before running:
```
AZURE_OPENAI_API_KEY=...
AZURE_OPENAI_ENDPOINT=...
AZURE_OPENAI_DEPLOYMENT=...
AZURE_OPENAI_API_VERSION=...
```

The server will fall back to interactive prompts if env vars are missing.

## Architecture

### Dual-Mode Application

The app has two operating modes controlled by `appStage` in the Zustand store:

- **Normal Mode**: Real task execution with multi-agent collaboration. Entry: `SetupScreen` → main dashboard (`ChatPanel` + `GanttPanel` + `AgentPanel`).
- **Benchmark Mode**: Controlled research experiments comparing 5 intervention strategies. Entry: `BenchmarkSetup` → main dashboard → `EvaluationPanel` → `ResultsDashboard`.

### Routing

`App.tsx` renders components based on `store.appStage`:
- `'setup'` → `SetupScreen`
- `'benchmark-setup'` → `BenchmarkSetup`
- `'benchmark-admin'` → `BenchmarkAdmin`
- `'results'` → `ResultsDashboard`
- default → main dashboard (Gantt + Chat + Agent panels)

### State Management

Single Zustand store (`src/store.ts`) with localStorage persistence (key: `'agent-company-evaluation'`). The store handles both session state (agents, messages, tasks) and benchmark state (experimentConfig, evaluation, experimentSnapshot).

### Backend (`server.js`)

Express server on port 3001. All routes are under `/api/`. Key endpoints:
- `POST /api/chat` — main multi-agent conversation loop, calls Azure OpenAI
- `POST /api/recommend-agents` — LLM-based agent suggestions for a task
- `POST /api/detect-decision-point` — critical intervention trigger detection
- `POST /api/generate-user-prompt` — copilot mode guidance generation
- `POST /api/evaluate-session` — LLM-as-judge auto evaluation
- `GET|PUT|DELETE /api/benchmarks/:id` — custom benchmark task CRUD (persisted to `data/benchmark-tasks.custom.json`)

In production (`npm run build`), the server serves the Vite build statically on port 5173. In dev, Vite proxies `/api` to port 3001.

### Multi-Agent Chat (`src/components/ChatPanel.tsx`)

The largest and most complex component (~41KB). Key behaviors:
- Parses agent invitations from LLM output: `[INVITE] Name|Role|Preferences`
- Parses mentions: `@AgentName`, `@所有代理`, `@用户`
- Manages conversation context window (last 14 messages by default)
- Integrates `InterventionEngine` to trigger overlays at appropriate moments
- Handles session end + evaluation handoff

### Intervention System

Five modes defined in `src/experiment/InterventionEngine.ts`:
- `autonomous` (0): No intervention
- `periodic` (1): Every N rounds (default 5)
- `critical` (2): Triggered by keywords (权衡, 决策, 风险高, etc.)
- `ondemand` (3): Manual or agent-initiated (`@用户`)
- `copilot` (4): Quick guidance options each round

### Benchmark & Evaluation

- Default tasks: `src/benchmark/tasks.ts`
- Custom tasks: `data/benchmark-tasks.custom.json` (file-based, version auto-incremented on update)
- Rubrics per category (software-design, creative-planning, problem-solving): `src/benchmark/rubrics.ts` — 4 dimensions, weighted 0–1 scores
- Process metrics (token estimation, agent utilization, timing): `src/benchmark/metrics.ts`
- Session logging: `src/experiment/SessionLogger.ts` — captures full session + freezes `experimentSnapshot` for reproducibility
- Results compared across task × version × intervention mode dimensions in `ResultsDashboard`
