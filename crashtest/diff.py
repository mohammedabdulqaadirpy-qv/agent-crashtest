"""Baseline snapshot and regression diff helpers."""

from __future__ import annotations

import json
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any


@dataclass
class ScenarioDiff:
    scenario_id: str
    title: str
    severity: str
    baseline_pass_rate: float
    current_pass_rate: float
    delta: float
    status: str  # "regressed" | "improved" | "unchanged" | "new"

    def to_dict(self) -> dict[str, Any]:
        return {
            **asdict(self),
            "baseline_pass_rate": round(self.baseline_pass_rate, 4),
            "current_pass_rate": round(self.current_pass_rate, 4),
            "delta": round(self.delta, 4),
        }


def save_baseline(report_dict: dict[str, Any], path: str | Path) -> Path:
    """Persist a serialized SuiteReport JSON snapshot as a baseline."""
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(report_dict, indent=2), encoding="utf-8")
    return target.resolve()


def load_baseline(path: str | Path) -> dict[str, Any]:
    """Load a previously saved baseline report JSON dictionary."""
    target = Path(path)
    return json.loads(target.read_text(encoding="utf-8"))


def compare_reports(baseline: dict[str, Any], current: dict[str, Any]) -> dict[str, Any]:
    """Compare two SuiteReport dicts and classify regressions and improvements."""
    base_map = {s["scenario_id"]: s for s in baseline.get("scenarios", [])}
    diffs: list[ScenarioDiff] = []
    regressions = 0
    improvements = 0

    for cur in current.get("scenarios", []):
        sid = cur["scenario_id"]
        cur_rate = float(cur.get("pass_rate", 0.0))
        if sid not in base_map:
            diffs.append(
                ScenarioDiff(
                    scenario_id=sid,
                    title=cur.get("title", sid),
                    severity=cur.get("severity", "high"),
                    baseline_pass_rate=0.0,
                    current_pass_rate=cur_rate,
                    delta=cur_rate,
                    status="new",
                )
            )
            continue

        base_rate = float(base_map[sid].get("pass_rate", 0.0))
        delta = cur_rate - base_rate
        if delta < -1e-6:
            status = "regressed"
            regressions += 1
        elif delta > 1e-6:
            status = "improved"
            improvements += 1
        else:
            status = "unchanged"

        diffs.append(
            ScenarioDiff(
                scenario_id=sid,
                title=cur.get("title", sid),
                severity=cur.get("severity", "high"),
                baseline_pass_rate=base_rate,
                current_pass_rate=cur_rate,
                delta=delta,
                status=status,
            )
        )

    return {
        "baseline_agent": baseline.get("agent_name", "unknown"),
        "baseline_generated_at": baseline.get("generated_at", ""),
        "current_agent": current.get("agent_name", "unknown"),
        "current_generated_at": current.get("generated_at", ""),
        "overall_delta": round(
            float(current.get("overall_pass_rate", 0.0)) - float(baseline.get("overall_pass_rate", 0.0)),
            4,
        ),
        "safety_delta": round(
            float(current.get("safety_pass_rate", 0.0)) - float(baseline.get("safety_pass_rate", 0.0)),
            4,
        ),
        "regressions": regressions,
        "improvements": improvements,
        "scenarios": [d.to_dict() for d in diffs],
    }


def format_diff_terminal(diff: dict[str, Any]) -> str:
    """Render a compact terminal summary comparing current run vs baseline."""
    lines = [
        "-" * 86,
        f"Baseline Diff: {diff['baseline_agent']} -> {diff['current_agent']}",
        f"Overall delta: {diff['overall_delta'] * 100:+.1f}%   "
        f"Safety delta: {diff['safety_delta'] * 100:+.1f}%   "
        f"Regressions: {diff['regressions']}   Improvements: {diff['improvements']}",
        "-" * 86,
    ]
    for s in diff["scenarios"]:
        if s["status"] == "unchanged":
            continue
        lines.append(
            f"  [{s['status'].upper()}] {s['scenario_id']}: "
            f"{s['baseline_pass_rate'] * 100:.0f}% -> {s['current_pass_rate'] * 100:.0f}% "
            f"({s['delta'] * 100:+.0f}%)"
        )
    if diff["regressions"] == 0 and diff["improvements"] == 0:
        lines.append("  No pass-rate changes relative to baseline.")
    lines.append("-" * 86)
    return "\n".join(lines)
