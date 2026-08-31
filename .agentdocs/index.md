# agent-company-research 索引

## 项目概览

自 `LLM/AgentCompany` 迁出的干净研究仓库。核心贡献：真实 CPM 调度（替代 mock GNN）、headless 实验循环、磁盘 session 持久化、LLM judge + rubric 融合评分、介入策略对照实验 harness。

**旧目录 `LLM/AgentCompany` 勿改。**

## 文档登记

| 路径 | 说明 |
|---|---|
| [README.md](../README.md) | Claims 表 + 快速开始 + API 成本估算 |
| [docs/scoring-mapping.md](../docs/scoring-mapping.md) | 五维 judge ↔ 四维 rubric 映射 |
| [CONSUME.md](../CONSUME.md) | 模板消费说明（继承 Phase 0） |
| `src/scheduling/cpmScheduler.ts` | CPM 实现 |
| `src/experiment/runExperimentLoop.ts` | 批量实验纯函数 |
| `scripts/run_intervention_experiment.py` | mock 对照 + 全量成本估算 |

## 关键约束

- 实验结果写入 `data/sessions/*.json`，不用 localStorage
- `INTERVENTION_CONFIDENCE_THRESHOLD` 默认 0.45，禁止硬编码回退
- 全量 150 次真 API 会话未默认执行；README 必须标明
- 勿提交 `.env` / API key

## 未完成 / 待用户确认

- 全量 5×10×3 真 API 对照实验（预算 ~$21 量级估算）
- 介入阈值敏感性分析（需扫参 + 真会话）
