#!/usr/bin/env python3
"""
介入策略对照实验 harness（mock 优先，可扩展真 API 烟测）。

设计（缩小版，相对原计划 5×10×3=150 次完整会话）：
  mock：5 模式 × 2 任务 × 1 重复 = 10 条合成 session
  真 API 烟测（可选）：INTERVENTION_EXP_LIVE=1 时 1 任务 × 1 模式 × 1 轮

输出：results/intervention_experiment/summary.json
"""

from __future__ import annotations

import json
import os
import random
import sys
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "results" / "intervention_experiment"

MODES = ["autonomous", "periodic", "critical", "ondemand", "copilot"]
TASKS = ["A1-online-bookstore-api", "A2-realtime-chat-schema"]

# 单次完整 benchmark 会话估算（含多轮 chat + 1 次 evaluate-session + 若干介入检测）
EST_CALLS_PER_SESSION = 28
EST_TOKENS_PER_CALL = 2500
EST_COST_USD_PER_1M_TOKENS = 2.0  # 智谱/Azure 量级粗估，勿当作账单


def synthetic_session(task_id: str, mode: str, seed: int) -> dict:
    rng = random.Random(seed)
    base_quality = rng.uniform(2.8, 4.5)
    mode_bonus = {
        "autonomous": -0.15,
        "periodic": 0.05,
        "critical": 0.12,
        "ondemand": 0.0,
        "copilot": 0.08,
    }.get(mode, 0)
    interventions = {
        "autonomous": 0,
        "periodic": rng.randint(2, 5),
        "critical": rng.randint(0, 3),
        "ondemand": rng.randint(0, 2),
        "copilot": rng.randint(1, 4),
    }[mode]
    judge_mean = max(1, min(5, base_quality + mode_bonus + rng.gauss(0, 0.2)))
    rubric = max(1, min(5, judge_mean + rng.gauss(0, 0.15)))
    blended = 0.5 * judge_mean + 0.5 * rubric
    return {
        "sessionId": f"mock-{task_id}-{mode}-{seed}",
        "taskId": task_id,
        "interventionMode": mode,
        "autoMetrics": {
            "totalRounds": rng.randint(8, 22),
            "userInterventionCount": interventions,
            "completeness": round(judge_mean, 2),
            "correctness": round(judge_mean + rng.gauss(0, 0.1), 2),
            "coherence": round(judge_mean + rng.gauss(0, 0.1), 2),
            "actionability": round(rubric, 2),
            "creativity": round(judge_mean + rng.gauss(0, 0.15), 2),
            "unifiedScore": {
                "judgeMean": round(judge_mean, 3),
                "rubricWeightedOverall": round(rubric, 3),
                "blendedOverall": round(blended, 3),
            },
        },
    }


def kruskal_wallis(groups: list[list[float]]) -> dict:
    """简易 Kruskal-Wallis H 检验（无 scipy 依赖）。"""
    labeled: list[tuple[float, int]] = []
    for gi, vals in enumerate(groups):
        labeled.extend((v, gi) for v in vals)
    n = len(labeled)
    if n == 0:
        return {"H": 0.0, "df": 0, "note": "empty"}
    ranked = sorted(range(n), key=lambda i: labeled[i][0])
    rank_sum = [0.0] * len(groups)
    i = 0
    while i < n:
        j = i
        while j + 1 < n and labeled[ranked[j + 1]][0] == labeled[ranked[i]][0]:
            j += 1
        avg_rank = (i + j + 2) / 2
        for k in range(i, j + 1):
            gi = labeled[ranked[k]][1]
            rank_sum[gi] += avg_rank
        i = j + 1
    ns = [len(g) for g in groups]
    h = (
        12 / (n * (n + 1))
        * sum(rs ** 2 / nj for rs, nj in zip(rank_sum, ns, strict=False) if nj > 0)
        - 3 * (n + 1)
    )
    df = sum(1 for nj in ns if nj > 0) - 1
    return {"H": round(h, 4), "df": df, "note": "p 值未算（样本量 mock）；真实验需 scipy.stats"}


def estimate_full_experiment_cost(
    modes: int = 5, tasks: int = 10, repeats: int = 3
) -> dict:
    sessions = modes * tasks * repeats
    calls = sessions * EST_CALLS_PER_SESSION
    tokens = calls * EST_TOKENS_PER_CALL
    usd = tokens / 1_000_000 * EST_COST_USD_PER_1M_TOKENS
    return {
        "sessions": sessions,
        "estimated_api_calls": calls,
        "estimated_tokens": tokens,
        "estimated_cost_usd": round(usd, 2),
        "assumptions": {
            "calls_per_session": EST_CALLS_PER_SESSION,
            "tokens_per_call": EST_TOKENS_PER_CALL,
            "usd_per_1m_tokens": EST_COST_USD_PER_1M_TOKENS,
        },
    }


def run_mock_experiment() -> dict:
    sessions = []
    seed = 42
    for task in TASKS:
        for mode in MODES:
            sessions.append(synthetic_session(task, mode, seed))
            seed += 1

    by_mode: dict[str, list[float]] = {m: [] for m in MODES}
    for s in sessions:
        by_mode[s["interventionMode"]].append(
            s["autoMetrics"]["unifiedScore"]["blendedOverall"]
        )

    groups = [by_mode[m] for m in MODES]
    kw = kruskal_wallis(groups)

    mode_means = {
        m: round(sum(v) / len(v), 3) if v else 0 for m, v in by_mode.items()
    }

    return {
        "schemaVersion": 1,
        "generatedAt": datetime.now(UTC).isoformat(),
        "mode": "mock",
        "design": {
            "modes": MODES,
            "tasks": TASKS,
            "repeats": 1,
            "sessions": len(sessions),
        },
        "full_scale_cost_estimate": estimate_full_experiment_cost(5, 10, 3),
        "reduced_design_cost_estimate": estimate_full_experiment_cost(5, 4, 3),
        "kruskal_wallis_blendedOverall": kw,
        "mode_means_blendedOverall": mode_means,
        "sessions": sessions,
        "not_executed": [
            "全量 5×10×3=150 次真 API 完整会话（成本约 full_scale_cost_estimate）",
            (
                "INTERVENTION_EXP_LIVE=1 真 API 烟测需配置 AZURE_OPENAI_API_KEY"
                "且未在本 harness 默认执行"
            ),
        ],
    }


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    summary = run_mock_experiment()

    if os.environ.get("INTERVENTION_EXP_LIVE") == "1":
        summary["live_smoke"] = {
            "status": "skipped",
            "reason": (
                "真 API 烟测需在运行中的 server.js + 前端 benchmark 流程手动触发；"
                "本脚本仅落盘 mock 对照"
            ),
        }

    out_path = OUT_DIR / "summary.json"
    out_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"已写入 {out_path}")
    print(f"mock sessions: {summary['design']['sessions']}")
    print(f"全量 150 会话估算成本: ${summary['full_scale_cost_estimate']['estimated_cost_usd']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
