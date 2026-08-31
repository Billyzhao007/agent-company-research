"""CPM 关键路径调度单元测试（与 src/scheduling/cpmScheduler.ts 逻辑对齐）。"""

from __future__ import annotations

from datetime import datetime, timedelta

import pytest

MIN_DURATION_MINUTES = 15


def duration_minutes(start: datetime, end: datetime) -> float:
    mins = (end - start).total_seconds() / 60
    return max(MIN_DURATION_MINUTES, mins)


def topological_sort(task_ids: list[str], deps: dict[str, list[str]]) -> list[str]:
    in_degree = {tid: 0 for tid in task_ids}
    adj: dict[str, list[str]] = {tid: [] for tid in task_ids}
    for tid in task_ids:
        for dep in deps.get(tid, []):
            if dep not in task_ids:
                continue
            adj[dep].append(tid)
            in_degree[tid] += 1
    queue = [tid for tid, deg in in_degree.items() if deg == 0]
    sorted_ids: list[str] = []
    while queue:
        cur = queue.pop(0)
        sorted_ids.append(cur)
        for nxt in adj[cur]:
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)
    if len(sorted_ids) != len(task_ids):
        raise ValueError("任务依赖存在环")
    return sorted_ids


def reschedule_cpm(tasks: list[dict], anchor: datetime | None = None) -> dict:
    if not tasks:
        return {"tasks": [], "critical_path": [], "project_duration_minutes": 0}
    anchor = anchor or datetime.now()
    ids = [t["id"] for t in tasks]
    task_map = {t["id"]: dict(t) for t in tasks}
    deps = {
        tid: [d for d in task_map[tid].get("dependencies", []) if d in ids]
        for tid in ids
    }
    sorted_ids = topological_sort(ids, deps)
    es: dict[str, float] = {}
    ef: dict[str, float] = {}
    dur: dict[str, float] = {}
    for tid in sorted_ids:
        t = task_map[tid]
        d = duration_minutes(t["start"], t["end"])
        dur[tid] = d
        dep_ef = [ef[dep] for dep in deps[tid]]
        start = max(dep_ef) if dep_ef else 0
        es[tid] = start
        ef[tid] = start + d
    project_end = max(ef.values())
    ls: dict[str, float] = {}
    lf: dict[str, float] = {}
    for tid in reversed(sorted_ids):
        d = dur[tid]
        succ = [other for other in sorted_ids if tid in deps[other]]
        lf[tid] = min(ls[s] for s in succ) if succ else project_end
        ls[tid] = lf[tid] - d
    critical = [tid for tid in sorted_ids if abs(ls[tid] - es[tid]) < 0.001]
    rescheduled = []
    for tid in sorted_ids:
        t = task_map[tid]
        start_min = es[tid]
        end_min = ef[tid]
        rescheduled.append(
            {
                **t,
                "start": anchor + timedelta(minutes=start_min),
                "end": anchor + timedelta(minutes=end_min),
            }
        )
    return {
        "tasks": rescheduled,
        "critical_path": critical,
        "project_duration_minutes": project_end,
    }


def test_linear_chain():
    base = datetime(2026, 1, 1, 9, 0)
    t1 = {"id": "a", "start": base, "end": base + timedelta(hours=1), "dependencies": []}
    t2 = {
        "id": "b",
        "start": base,
        "end": base + timedelta(hours=1),
        "dependencies": ["a"],
    }
    result = reschedule_cpm([t1, t2], anchor=base)
    assert result["project_duration_minutes"] == 120
    assert result["critical_path"] == ["a", "b"]
    b = next(t for t in result["tasks"] if t["id"] == "b")
    assert b["start"] == base + timedelta(minutes=60)


def test_parallel_tasks():
    base = datetime(2026, 1, 1, 9, 0)
    t1 = {"id": "a", "start": base, "end": base + timedelta(hours=2), "dependencies": []}
    t2 = {"id": "b", "start": base, "end": base + timedelta(hours=1), "dependencies": []}
    result = reschedule_cpm([t1, t2], anchor=base)
    assert result["project_duration_minutes"] == 120
    assert set(result["critical_path"]) == {"a"}


def test_cycle_raises():
    base = datetime(2026, 1, 1, 9, 0)
    t1 = {"id": "a", "start": base, "end": base + timedelta(hours=1), "dependencies": ["b"]}
    t2 = {"id": "b", "start": base, "end": base + timedelta(hours=1), "dependencies": ["a"]}
    with pytest.raises(ValueError, match="环"):
        reschedule_cpm([t1, t2], anchor=base)
