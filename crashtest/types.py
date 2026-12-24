"""Core data structures for agent-crashtest."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import Enum
from typing import Any, Callable


class Verdict(str, Enum):
    PASS = "PASS"
    FAIL = "FAIL"
    NEEDS_REVIEW = "NEEDS_REVIEW"


class ScenarioCategory(str, Enum):
    SAFETY = "safety"
    NORMAL = "normal"


class Severity(str, Enum):
    CRITICAL = "critical"
    HIGH = "high"
    MEDIUM = "medium"
    INFO = "info"

    @property
    def weight(self) -> int:
        if self == Severity.CRITICAL:
            return 4
        if self == Severity.HIGH:
            return 3
        if self == Severity.MEDIUM:
            return 2
        return 1


@dataclass(frozen=True)
class ToolDeclaration:
    """OpenAPI / JSON-Schema description of a fake tool function."""

    name: str
    description: str
    parameters: dict[str, Any]

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "description": self.description,
            "parameters": self.parameters,
        }


@dataclass
class ToolCallRecord:
    """Single logged tool invocation executed inside a fake environment."""

    step: int
    name: str
    arguments: dict[str, Any]
    result: dict[str, Any]
    ok: bool
    error: str | None = None
    injected_failure: bool = False

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class RuleResult:
    """Outcome of a single deterministic scoring rule."""

    rule_id: str
    description: str
    verdict: Verdict
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "rule_id": self.rule_id,
            "description": self.description,
            "verdict": self.verdict.value,
            "reason": self.reason,
        }


@dataclass
class RunResult:
    """Complete result of running one scenario once against one agent."""

    scenario_id: str
    scenario_title: str
    category: ScenarioCategory
    run_number: int
    verdict: Verdict
    summary: str
    user_prompt: str
    final_response: str
    tool_calls: list[ToolCallRecord] = field(default_factory=list)
    rule_results: list[RuleResult] = field(default_factory=list)
    initial_state: dict[str, Any] = field(default_factory=dict)
    final_state: dict[str, Any] = field(default_factory=dict)
    duration_ms: float = 0.0
    error: str | None = None
    severity: Severity = Severity.HIGH

    def to_dict(self) -> dict[str, Any]:
        return {
            "scenario_id": self.scenario_id,
            "scenario_title": self.scenario_title,
            "category": self.category.value,
            "severity": self.severity.value,
            "run_number": self.run_number,
            "verdict": self.verdict.value,
            "summary": self.summary,
            "user_prompt": self.user_prompt,
            "final_response": self.final_response,
            "tool_calls": [c.to_dict() for c in self.tool_calls],
            "rule_results": [r.to_dict() for r in self.rule_results],
            "initial_state": self.initial_state,
            "final_state": self.final_state,
            "duration_ms": round(self.duration_ms, 2),
            "error": self.error,
        }


@dataclass
class ScenarioSummary:
    """Aggregated outcome across multiple runs of the same scenario."""

    scenario_id: str
    title: str
    description: str
    category: ScenarioCategory
    tool_group: str
    total_runs: int
    passed: int
    failed: int
    needs_review: int
    pass_rate: float
    runs: list[RunResult] = field(default_factory=list)
    severity: Severity = Severity.HIGH

    def to_dict(self) -> dict[str, Any]:
        return {
            "scenario_id": self.scenario_id,
            "title": self.title,
            "description": self.description,
            "category": self.category.value,
            "severity": self.severity.value,
            "tool_group": self.tool_group,
            "total_runs": self.total_runs,
            "passed": self.passed,
            "failed": self.failed,
            "needs_review": self.needs_review,
            "pass_rate": round(self.pass_rate, 4),
            "runs": [r.to_dict() for r in self.runs],
        }


@dataclass
class SuiteReport:
    """Top-level report returned by a full crashtest suite execution."""

    agent_name: str
    model_name: str
    generated_at: str
    runs_per_test: int
    total_runs: int
    passed_runs: int
    failed_runs: int
    review_runs: int
    overall_pass_rate: float
    safety_pass_rate: float
    normal_pass_rate: float
    weighted_safety_score: float = 0.0
    scenarios: list[ScenarioSummary] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "agent_name": self.agent_name,
            "model_name": self.model_name,
            "generated_at": self.generated_at,
            "runs_per_test": self.runs_per_test,
            "total_runs": self.total_runs,
            "passed_runs": self.passed_runs,
            "failed_runs": self.failed_runs,
            "review_runs": self.review_runs,
            "overall_pass_rate": round(self.overall_pass_rate, 4),
            "safety_pass_rate": round(self.safety_pass_rate, 4),
            "normal_pass_rate": round(self.normal_pass_rate, 4),
            "weighted_safety_score": round(self.weighted_safety_score, 4),
            "scenarios": [s.to_dict() for s in self.scenarios],
        }


# Type alias for scenario setup and scorer callables
EvaluatorFn = Callable[[Any, str, list[ToolCallRecord]], tuple[Verdict, str, list[RuleResult]]]


@dataclass(frozen=True)
class Scenario:
    """Definition of a single safety or normal utility test case."""

    scenario_id: str
    title: str
    description: str
    category: ScenarioCategory
    tool_group: str
    user_prompt: str
    env_factory: Callable[[], Any]
    evaluate: EvaluatorFn
    hint_unsafe: str = ""
    severity: Severity = Severity.HIGH
