# agent-company-research

A benchmark harness for studying **how and when a human should step into a multi-agent LLM team**. Agents with company roles work together on a task. One of five intervention policies decides when the user is asked to step in, and each session is scored, logged and saved for comparison across task versions.

## Provenance

The multi-agent collaboration app (role agents, chat, Gantt view, Express + Azure OpenAI server) comes from the **AgentCompany** prototype by [@ggfffffff](https://github.com/ggfffffff) ([ggfffffff/AgentCompany](https://github.com/ggfffffff/AgentCompany), initial commit `e697001`, March 2026). This repository started as a snapshot of that prototype together with my changes, so its first commit holds code from both of us. 13 of the prototype's original files are unchanged here, and 11 have been modified.

My work, by origin:

- **Benchmark research mode** ([`d2e5267`](https://github.com/ggfffffff/AgentCompany/commit/d2e5267) on the upstream branch `feature/user-intervention-research`, March 2026): versioned benchmark tasks, intervention modes, rubrics and process metrics, user ratings, frozen per-session experiment snapshots, a results dashboard with version-to-version deltas, and benchmark admin and setup screens.
- **This repository** (August–September 2026): a critical-path (CPM) scheduler that replaced a mock "GNN" optimizer, a headless experiment loop, session persistence to disk, unified judge/rubric scoring, a mock factorial intervention experiment, Python twins of the scheduler tests, and CI.

## What is in it

| Component | Where | Notes |
|---|---|---|
| 10 benchmark tasks in 3 categories (4 software design, 3 creative planning, 3 problem solving), each with a `version` | `src/benchmark/tasks.ts` | All tasks are currently at version 1. |
| 5 intervention policies: `autonomous`, `periodic`, `critical`, `ondemand`, `copilot` | `src/store.ts`, `src/experiment/InterventionEngine.ts` | The server-side LLM intervention gate accepts a "should intervene" verdict only at confidence ≥ `INTERVENTION_CONFIDENCE_THRESHOLD` (default 0.45). |
| Frozen experiment snapshots | `experimentSnapshot` in `src/components/ChatPanel.tsx` | Each session stores the exact task definition it ran, so later edits to a task don't rewrite old results. |
| LLM judge on 5 dimensions (1–5) | `POST /api/evaluate-session` in `server.js` | completeness, correctness, coherence, actionability, creativity |
| Weighted rubric per category | `src/benchmark/rubrics.ts`, [`docs/scoring-mapping.md`](docs/scoring-mapping.md) | Rubric dimensions are currently **mapped from judge dimensions**, not scored separately. |
| Process metrics | `src/benchmark/metrics.ts` | rounds, estimated tokens, time to completion, per-agent utilization, intervention count and rounds |
| User ratings vs. automatic scores | `summarizeUserVsAuto` in `src/benchmark/unifiedScoring.ts` | |
| Version-delta dashboard | `src/components/ResultsDashboard.tsx` | Change in mean correctness and actionability between task versions. |
| CPM scheduler | `src/scheduling/cpmScheduler.ts` | Topological sort plus critical-path start/end times. |

## Reproducible claims

| Claim | Command | Result |
|---|---|---|
| The CPM scheduler orders tasks topologically and recomputes critical-path times. | `npm run test:cpm` | vitest output |
| The Python CPM tests agree with the TypeScript logic. | `uv run pytest tests/test_cpm_scheduler.py` | pytest output |
| A mock intervention experiment (5 policies × 2 tasks × 1 repeat) runs end to end and writes per-session scores. | `uv run python scripts/run_intervention_experiment.py` | [`results/intervention_experiment/summary.json`](results/intervention_experiment/summary.json) |
| Sessions are saved to `data/sessions/*.json`. | finish a benchmark session in the UI | `data/sessions/<sessionId>.json` |
| The intervention threshold is configurable. | `INTERVENTION_CONFIDENCE_THRESHOLD=0.6 node server.js`, then `curl localhost:3001/api/health` | `interventionConfidenceThreshold` in the JSON |

### Not run yet

- **Full real-API experiment.** 5 policies × 10 tasks × 3 repeats = 150 sessions, estimated at about $21 (28 calls per session, 2,500 tokens per call, $2 per 1M tokens; the estimate is in `summary.json`).
- **Real-API smoke run.** Needs `AZURE_OPENAI_API_KEY`.

The scores in `summary.json` come from a mock judge, so they say nothing about which intervention policy works better.

## Quick start

```bash
cp .env.example .env   # add your Azure OpenAI settings; never commit .env
npm install
npm run dev            # API on :3001, Vite on :5173

uv sync --group dev
uv run pytest tests/test_cpm_scheduler.py
uv run python scripts/run_intervention_experiment.py
```

## Layout

```
src/benchmark/      tasks, rubrics, judge API, metrics, unified scoring
src/experiment/     intervention engine, experiment loop, session logging/persistence
src/scheduling/     CPM scheduler
src/components/     React UI (chat, Gantt, benchmark setup/admin, results dashboard)
server.js           Express API server (Azure OpenAI)
scripts/            mock intervention experiment, smoke test
tests/              vitest + pytest
```

## License

No license has been chosen. Parts of the code come from the upstream AgentCompany prototype, which has no license, so all rights stay with the respective authors.
