# 评分体系映射说明

AgentCompany 并行使用两套评分：

## LLM Judge（五维，1–5）

| 维度 | 含义 |
|---|---|
| completeness | 交付物覆盖度 |
| correctness | 技术与逻辑正确性 |
| coherence | 多代理输出一致性 |
| actionability | 可落地性与步骤清晰度 |
| creativity | 创新性与差异化 |

## Rubric（按任务类别，四维加权）

见 `src/benchmark/rubrics.ts`，每类 4 个维度，权重和为 1。

## 映射规则

实现于 `src/benchmark/unifiedScoring.ts`：

| 任务类别 | Rubric 维度 | Judge 来源 |
|---|---|---|
| software-design | 完整性 | completeness |
| software-design | 正确性 | correctness |
| software-design | 可执行性 | actionability |
| software-design | 协同一致性 | coherence |
| creative-planning | 完整性 | completeness |
| creative-planning | 可行性 | actionability（回退 correctness） |
| creative-planning | 创新性 | creativity |
| creative-planning | 可执行性 | actionability |
| problem-solving | 问题定位 | correctness |
| problem-solving | 分析深度 | coherence（回退 correctness） |
| problem-solving | 方案质量 | actionability |
| problem-solving | 协同一致性 | coherence |

## 融合 overall

```
blendedOverall = 0.5 × rubricWeightedOverall + 0.5 × judgeMean
```

其中 `rubricWeightedOverall = Σ(score_i × weight_i)`，`judgeMean` 为五维算术平均。

会话落盘时 `autoMetrics.unifiedScore` 携带完整映射报告，便于 ResultsDashboard 与实验脚本复现。
