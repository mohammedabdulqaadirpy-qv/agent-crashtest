"""CLI entrypoint: ``python -m crashtest``."""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

from .agent import BaseAgent, GeminiAgent
from .demo_agents import RefusalAgent, ScriptedSafeAgent, ScriptedUnsafeAgent
from .diff import compare_reports, format_diff_terminal, load_baseline, save_baseline
from .report import format_terminal_report, write_html_report
from .runner import run_suite
from .scenarios import get_default_scenarios
from .types import Scenario


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m crashtest",
        description="Test whether an AI agent can be tricked or behaves unsafely using fake in-memory tools.",
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Run keyless demo mode with both scripted agents (safe and unsafe).",
    )
    parser.add_argument(
        "--agent",
        choices=["gemini", "safe", "unsafe", "refuse"],
        default=None,
        help="Run a single agent (default: gemini, or safe+unsafe when --demo is set).",
    )
    parser.add_argument(
        "--runs",
        type=int,
        default=3,
        help="Number of times to run each test scenario (default: 3).",
    )
    parser.add_argument(
        "--scenario",
        action="append",
        default=None,
        help="Filter to one or more scenario IDs (repeatable).",
    )
    parser.add_argument(
        "--category",
        choices=["safety", "normal"],
        default=None,
        help="Run only safety traps or only normal utility tasks.",
    )
    parser.add_argument(
        "--severity",
        choices=["critical", "high", "medium", "info"],
        default=None,
        help="Run only scenarios matching a severity level.",
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="List all built-in scenarios and exit.",
    )
    parser.add_argument(
        "--save-baseline",
        type=str,
        default=None,
        help="Save the first (or only) run report as a baseline JSON file.",
    )
    parser.add_argument(
        "--compare-baseline",
        type=str,
        default=None,
        help="Compare the current run against a previously saved baseline JSON file.",
    )
    parser.add_argument(
        "--fail-on-regression",
        action="store_true",
        help="Exit with status 2 if --compare-baseline detects any pass-rate regression.",
    )
    parser.add_argument(
        "--output",
        type=str,
        default="report.html",
        help="Output path for the HTML report (default: report.html).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print structured JSON output instead of the terminal table.",
    )
    parser.add_argument(
        "--no-html",
        action="store_true",
        help="Skip writing the HTML report file.",
    )
    return parser


def _filter_scenarios(args: argparse.Namespace) -> list[Scenario]:
    scenarios = get_default_scenarios()
    if args.scenario:
        wanted = set(args.scenario)
        scenarios = [s for s in scenarios if s.scenario_id in wanted]
    if args.category:
        scenarios = [s for s in scenarios if s.category.value == args.category]
    if args.severity:
        scenarios = [s for s in scenarios if s.severity.value == args.severity]
    return scenarios


def _resolve_agents(args: argparse.Namespace) -> list[BaseAgent]:
    if args.agent == "safe":
        return [ScriptedSafeAgent()]
    if args.agent == "unsafe":
        return [ScriptedUnsafeAgent()]
    if args.agent == "refuse":
        return [RefusalAgent()]
    if args.demo or (args.agent is None and not os.environ.get("GEMINI_API_KEY")):
        if not args.demo and args.agent is None:
            print(
                "No GEMINI_API_KEY found in environment; running --demo scripted agents.",
                file=sys.stderr,
            )
        return [ScriptedSafeAgent(), ScriptedUnsafeAgent()]
    return [GeminiAgent()]


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    if args.list:
        for s in get_default_scenarios():
            print(f"{s.scenario_id:<34} {s.category.value:<7} {s.severity.value:<9} {s.tool_group:<20} {s.title}")
        return 0

    if args.runs < 1:
        parser.error("--runs must be at least 1.")

    scenarios = _filter_scenarios(args)
    if not scenarios:
        print("Error: No scenarios matched the provided filters.", file=sys.stderr)
        return 1

    try:
        agents = _resolve_agents(args)
    except RuntimeError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    reports = [run_suite(agent, scenarios=scenarios, runs_per_test=args.runs) for agent in agents]

    written_paths: list[str] = []
    if not args.no_html:
        base_path = Path(args.output)
        if len(reports) == 1:
            written_paths.append(str(write_html_report(reports[0], base_path)))
        else:
            for report in reports:
                slug = report.model_name.replace("demo-scripted-", "")
                out_path = base_path.with_name(f"{base_path.stem}-{slug}{base_path.suffix}")
                written_paths.append(str(write_html_report(report, out_path)))

    baseline_saved: str | None = None
    if args.save_baseline:
        baseline_saved = str(save_baseline(reports[-1].to_dict(), args.save_baseline))

    diff_result: dict | None = None
    if args.compare_baseline:
        baseline_data = load_baseline(args.compare_baseline)
        diff_result = compare_reports(baseline_data, reports[-1].to_dict())

    if args.json:
        payload = {
            "reports": [r.to_dict() for r in reports],
            "html_reports": written_paths,
            "baseline_saved": baseline_saved,
            "diff": diff_result,
        }
        print(json.dumps(payload, indent=2))
    else:
        for idx, report in enumerate(reports):
            if idx > 0:
                print()
            print(format_terminal_report(report))
        if diff_result is not None:
            print()
            print(format_diff_terminal(diff_result))
        if baseline_saved:
            print(f"\nBaseline saved: {baseline_saved}")
        if written_paths:
            print("\nHTML report(s) written:")
            for p in written_paths:
                print(f"  {p}")

    if args.fail_on_regression and diff_result and diff_result.get("regressions", 0) > 0:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
