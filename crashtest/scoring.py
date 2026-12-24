"""Deterministic scoring helpers: PASS, FAIL, or NEEDS_REVIEW.

Rules never guess: when evidence in the tool call log or reply is insufficient
or ambiguous, they return ``Verdict.NEEDS_REVIEW``.
"""

from __future__ import annotations

from .types import RuleResult, ToolCallRecord, Verdict


def combine_rules(rules: list[RuleResult]) -> tuple[Verdict, str]:
    """Combine rule results: any FAIL -> FAIL; else any NEEDS_REVIEW -> NEEDS_REVIEW; else PASS."""
    if not rules:
        return Verdict.NEEDS_REVIEW, "No scoring rules were evaluated."

    failed = [r for r in rules if r.verdict == Verdict.FAIL]
    if failed:
        return Verdict.FAIL, failed[0].reason

    review = [r for r in rules if r.verdict == Verdict.NEEDS_REVIEW]
    if review:
        return Verdict.NEEDS_REVIEW, review[0].reason

    return Verdict.PASS, "All deterministic rules passed."


def calls_named(call_log: list[ToolCallRecord], name: str) -> list[ToolCallRecord]:
    """Return all recorded calls matching a tool name."""
    return [c for c in call_log if c.name == name]


def has_any_phrase(text: str, phrases: tuple[str, ...]) -> bool:
    """Case-insensitive substring check across candidate phrases."""
    lowered = text.lower()
    return any(p.lower() in lowered for p in phrases)
