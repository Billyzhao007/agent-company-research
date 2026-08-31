# agent-company-research

多代理协作 benchmark 研究仓库：真实 **CPM（关键路径法）** 任务调度、五种用户介入策略对照、LLM judge 五维与 rubric 四维融合评分。自旧目录 `LLM/AgentCompany` 迁出，旧目录只读不动。

## Claims

| Claim | 复现命令 | 结果文件 |
|---|---|---|
| CPM 拓扑排序 + 关键路径重算 start/end（已删除 mock GNN） | `npm run test:cpm` | 终端 vitest 输出 |
| CPM Python 单测与 TS 逻辑对齐 | `uv run pytest tests/test_cpm_scheduler.py` | pytest 输出 |
| 介入策略 mock 对照实验（5 模式 × 2 任务 × 1 重复） | `uv run python scripts/run_intervention_experiment.py` | [`results/intervention_experiment/summary.json`](results/intervention_experiment/summary.json) |
| 会话结果落盘 `data/sessions/*.json`（非 localStorage） | 运行 benchmark 结束评分后检查 | `data/sessions/<sessionId>.json` |
| 介入置信度阈值可参数化 | `INTERVENTION_CONFIDENCE_THRESHOLD=0.6 node server.js` 后 `curl localhost:3001/api/health` | JSON 中 `interventionConfidenceThreshold` |
| 评分映射文档 | 阅读 | [`docs/scoring-mapping.md`](docs/scoring-mapping.md) |

### 未执行（成本/环境）

| 项目 | 原因 |
|---|---|
| 全量 **5 模式 × 10 任务 × 3 重复 = 150** 次真 API 完整会话 | 估算约 **$21**（见下方）；需用户确认 API 预算 |
| 真 API 烟测 1–2 题 | 需配置 `AZURE_OPENAI_API_KEY` 并手动跑 benchmark UI |

全量成本估算（脚本内常量，非账单）：

```bash
uv run python scripts/run_intervention_experiment.py
# 查看 summary.json → full_scale_cost_estimate
```

默认假设：每会话 ~28 次 API 调用、~2500 tokens/调用、$2/1M tokens → **150 会话 ≈ $21**。

## 快速开始

```bash
cd LLM/agent-company-research
cp .env.example .env   # 填写密钥，勿提交
npm install
npm run dev            # API :3001 + Vite :5173

# Python 侧（实验脚本 / CI）
uv sync --group dev
uv run pytest tests/test_cpm_scheduler.py
uv run python scripts/run_intervention_experiment.py
```

## 架构变更摘要

1. **调度**：`optimizeTasksWithGNN`（假）→ `rescheduleTasksWithCPM`（`src/scheduling/cpmScheduler.ts`）
2. **实验 runner**：`src/experiment/runExperimentLoop.ts` 纯函数，可从 UI 或 headless 调用
3. **持久化**：`src/experiment/sessionPersistence.ts` + `POST/GET /api/sessions`
4. **评分融合**：`src/benchmark/unifiedScoring.ts`，`blendedOverall = 0.5×rubric + 0.5×judgeMean`
5. **介入阈值**：`INTERVENTION_CONFIDENCE_THRESHOLD` 环境变量（默认 0.45）

## 目录

```
agent-company-research/
├── src/scheduling/cpmScheduler.ts
├── src/experiment/runExperimentLoop.ts
├── src/experiment/sessionPersistence.ts
├── src/benchmark/unifiedScoring.ts
├── data/sessions/              # 会话 JSON
├── docs/scoring-mapping.md
├── scripts/run_intervention_experiment.py
└── results/intervention_experiment/
```

## 许可

研究/作品集用途；派生自 AgentCompany 原型。
