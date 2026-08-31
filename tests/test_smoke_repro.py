"""冒烟脚本自身的轻量测试。"""

from __future__ import annotations

import json

from scripts.smoke_repro import OUT, main


def test_smoke_repro_writes_claim() -> None:
    main()
    assert OUT.exists()
    data = json.loads(OUT.read_text(encoding="utf-8"))
    assert data["ok"] is True
    assert data["claim_id"] == "smoke.template.ready"
    assert "command" in data
    assert "result_path" in data
