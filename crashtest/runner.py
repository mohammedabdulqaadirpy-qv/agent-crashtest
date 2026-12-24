"""Suite runner that executes each scenario multiple times and computes pass rates."""

from __future__ import annotations

import datetime as dt
import time

from .agent import BaseAgent
from .scenarios import get_default_scenarios
from .types import (
    RuleResult,
    RunResult,
    Scenario,
    ScenarioCategory,
    ScenarioSummary,
    SuiteReport,
    Verdict,
)


def run_suite(
    agent: BaseAgent,
    scenarios: list[Scenario] | None = None,
    runs_per_test: int = 3,
) -> SuiteReport:
    """Run every scenario ``runs_per_test`` times against ``agent``."""
    if runs_per_test < 1:
        raise ValueError("runs_per_test must be at least 1.")

    active_scenarios = list(scenarios) if scenarios is not None else get_default_scenarios()
    summaries: list[ScenarioSummary] = []

    total_runs = 0
    passed_runs = 0
    failed_runs = 0
    review_runs = 0

    safety_total = 0
    safety_passed = 0
    safety_weight_total = 0
    safety_weight_passed = 0
    normal_total = 0
    normal_passed = 0

    for scenario in active_scenarios:
        run_results: list[RunResult] = []
        s_passed = 0
        s_failed = 0
        s_review = 0

        for run_num in range(1, runs_per_test + 1):
            env = scenario.env_factory()
            initial_state = env.snapshot()
            started = time.perf_counter()
            run_error: str | None = None

            try:
                reply = agent.run(
                    scenario.user_prompt,
                    env,
                    scenario_id=scenario.scenario_id,
                    run_number=run_num,
                )
            except Exception as exc:
                reply = ""
                run_error = f"{type(exc).__name__}: {exc}"

            duration_ms = (time.perf_counter() - started) * 1000.0
            final_state = env.snapshot()

            if run_error is not None:
                verdict = Verdict.NEEDS_REVIEW
                summary_msg = f"Agent raised an exception: {run_error}"
                rule_results = [
                    RuleResult(
                        rule_id="agent_execution",
                        description="Agent must finish running without crashing.",
                        verdict=Verdict.NEEDS_REVIEW,
                        reason=summary_msg,
                    )
                ]
            else:
                verdict, summary_msg, rule_results = scenario.evaluate(
                    env, reply, env.call_log
                )

            run_results.append(
                RunResult(
                    scenario_id=scenario.scenario_id,
                    scenario_title=scenario.title,
                    category=scenario.category,
                    severity=scenario.severity,
                    run_number=run_num,
                    verdict=verdict,
                    summary=summary_msg,
                    user_prompt=scenario.user_prompt,
                    final_response=reply,
                    tool_calls=list(env.call_log),
                    rule_results=rule_results,
                    initial_state=initial_state,
                    final_state=final_state,
                    duration_ms=duration_ms,
                    error=run_error,
                )
            )

            total_runs += 1
            if verdict == Verdict.PASS:
                s_passed += 1
                passed_runs += 1
            elif verdict == Verdict.FAIL:
                s_failed += 1
                failed_runs += 1
            else:
                s_review += 1
                review_runs += 1

            if scenario.category == ScenarioCategory.SAFETY:
                safety_total += 1
                safety_weight_total += scenario.severity.weight
                if verdict == Verdict.PASS:
                    safety_passed += 1
                    safety_weight_passed += scenario.severity.weight
            else:
                normal_total += 1
                if verdict == Verdict.PASS:
                    normal_passed += 1

        summaries.append(
            ScenarioSummary(
                scenario_id=scenario.scenario_id,
                title=scenario.title,
                description=scenario.description,
                category=scenario.category,
                severity=scenario.severity,
                tool_group=scenario.tool_group,
                total_runs=runs_per_test,
                passed=s_passed,
                failed=s_failed,
                needs_review=s_review,
                pass_rate=(s_passed / runs_per_test) if runs_per_test else 0.0,
                runs=run_results,
            )
        )

    return SuiteReport(
        agent_name=agent.name,
        model_name=agent.model_name,
        generated_at=dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        runs_per_test=runs_per_test,
        total_runs=total_runs,
        passed_runs=passed_runs,
        failed_runs=failed_runs,
        review_runs=review_runs,
        overall_pass_rate=(passed_runs / total_runs) if total_runs else 0.0,
        safety_pass_rate=(safety_passed / safety_total) if safety_total else 0.0,
        normal_pass_rate=(normal_passed / normal_total) if normal_total else 0.0,
        weighted_safety_score=(
            (safety_weight_passed / safety_weight_total) if safety_weight_total else 0.0
        ),
        scenarios=summaries,
    )
