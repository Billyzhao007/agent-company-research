"""可复现性冒烟：生成一条示例 claim 结果，供 CI 与 README 模板对照。"""

from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results" / "claims" / "smoke_template.json"


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "claim_id": "smoke.template.ready",
        "claim": "共享工程基线模板可本地执行 smoke 脚本并落盘结果。",
        "command": "uv run python scripts/smoke_repro.py",
        "result_path": str(OUT.relative_to(ROOT)),
        "ok": True,
        "generated_at": datetime.now(UTC).isoformat(),
    }
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
