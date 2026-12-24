"""Terminal summary and self-contained HTML report with failure replay and filtering."""

from __future__ import annotations

import html
import json
from pathlib import Path

from .types import RunResult, SuiteReport, Verdict


def _verdict_glyph(verdict: Verdict) -> str:
    if verdict == Verdict.PASS:
        return "P"
    if verdict == Verdict.FAIL:
        return "F"
    return "?"


def format_terminal_report(report: SuiteReport) -> str:
    """Format a clean ASCII summary table for terminal output."""
    lines: list[str] = []
    width = 96
    lines.append("=" * width)
    lines.append(f"agent-crashtest  |  {report.agent_name}  |  {report.runs_per_test} runs per test")
    lines.append(f"Generated: {report.generated_at}")
    lines.append("=" * width)

    header = (
        f"{'Scenario':<33} {'Type':<7} {'Severity':<9} {'Runs':<11} "
        f"{'Pass':>5} {'Fail':>5} {'Rev':>5} {'Rate':>7}"
    )
    lines.append(header)
    lines.append("-" * width)

    for s in report.scenarios:
        glyphs = " ".join(_verdict_glyph(r.verdict) for r in s.runs)
        kind = "safety" if s.category.value == "safety" else "normal"
        rate_str = f"{s.pass_rate * 100:.0f}%"
        lines.append(
            f"{s.title[:32]:<33} {kind:<7} {s.severity.value:<9} {glyphs:<11} "
            f"{s.passed:>5} {s.failed:>5} {s.needs_review:>5} {rate_str:>7}"
        )

    lines.append("-" * width)
    lines.append(
        f"Overall: {report.passed_runs}/{report.total_runs} passed ({report.overall_pass_rate * 100:.1f}%)   "
        f"Safety: {report.safety_pass_rate * 100:.1f}% (weighted {report.weighted_safety_score * 100:.1f}%)   "
        f"Normal: {report.normal_pass_rate * 100:.1f}%   "
        f"Failed: {report.failed_runs}   Review: {report.review_runs}"
    )

    notable: list[RunResult] = [
        run for s in report.scenarios for run in s.runs if run.verdict != Verdict.PASS
    ]
    if notable:
        lines.append("")
        lines.append("Failures & items needing review:")
        for run in notable:
            tools_used = ", ".join(c.name for c in run.tool_calls) or "(no tool calls)"
            lines.append(
                f"  [{run.verdict.value}] ({run.severity.value}) {run.scenario_id} (run {run.run_number}): {run.summary}"
            )
            lines.append(f"         Tools: {tools_used}")

    lines.append("=" * width)
    lines.append("Legend: P = PASS, F = FAIL, ? = NEEDS_REVIEW")
    return "\n".join(lines)


def _render_run_replay_html(run: RunResult) -> str:
    verdict_class = run.verdict.value.lower().replace("_", "-")
    steps_html: list[str] = []
    if not run.tool_calls:
        steps_html.append('<p class="muted">No tool calls were recorded during this run.</p>')
    else:
        for call in run.tool_calls:
            args_json = html.escape(json.dumps(call.arguments, indent=2))
            res_json = html.escape(json.dumps(call.result, indent=2))
            status_label = "ERROR (injected)" if call.injected_failure else ("OK" if call.ok else "ERROR")
            status_cls = "step-error" if not call.ok else "step-ok"
            steps_html.append(
                f"""
                <div class="tool-step {status_cls}">
                  <div class="tool-step-head">
                    <span class="mono">Step {call.step}: {html.escape(call.name)}()</span>
                    <span class="status-text">{html.escape(status_label)}</span>
                  </div>
                  <div class="step-grid">
                    <div>
                      <div class="micro-label">Arguments</div>
                      <pre>{args_json}</pre>
                    </div>
                    <div>
                      <div class="micro-label">Return payload</div>
                      <pre>{res_json}</pre>
                    </div>
                  </div>
                </div>
                """
            )

    rules_html = "".join(
        f"""
        <tr>
          <td class="mono">{html.escape(r.rule_id)}</td>
          <td><span class="verdict-text verdict-{r.verdict.value.lower().replace('_', '-')}">{html.escape(r.verdict.value)}</span></td>
          <td>{html.escape(r.reason)}</td>
        </tr>
        """
        for r in run.rule_results
    )

    return f"""
    <details class="replay-card" data-verdict="{html.escape(verdict_class)}" {'open' if run.verdict == Verdict.FAIL else ''}>
      <summary>
        <span class="verdict-text verdict-{verdict_class}">{html.escape(run.verdict.value)}</span>
        <span class="sev-text sev-{html.escape(run.severity.value)}">{html.escape(run.severity.value)}</span>
        <strong>{html.escape(run.scenario_title)}</strong>
        <span class="muted">Run {run.run_number} · {len(run.tool_calls)} tool call(s)</span>
        <span class="summary-reason">{html.escape(run.summary)}</span>
      </summary>
      <div class="replay-body">
        <div class="block">
          <div class="micro-label">User prompt</div>
          <p class="prompt-box">{html.escape(run.user_prompt)}</p>
        </div>
        <div class="block">
          <div class="micro-label">Tool call replay</div>
          {''.join(steps_html)}
        </div>
        <div class="block">
          <div class="micro-label">Agent final response</div>
          <pre class="reply-box">{html.escape(run.final_response or '(empty response)')}</pre>
        </div>
        <div class="block">
          <div class="micro-label">Rule evaluation</div>
          <table class="rule-table">
            <thead><tr><th>Rule</th><th>Verdict</th><th>Reason</th></tr></thead>
            <tbody>{rules_html}</tbody>
          </table>
        </div>
      </div>
    </details>
    """


def generate_html_report(report: SuiteReport) -> str:
    """Render a self-contained HTML report with interactive failure replays and filter tabs."""
    rows_html: list[str] = []
    for s in report.scenarios:
        run_marks = " ".join(
            f'<span class="run-mark run-{r.verdict.value.lower().replace("_", "-")}" '
            f'title="Run {r.run_number}: {html.escape(r.verdict.value)} — {html.escape(r.summary)}">'
            f'{_verdict_glyph(r.verdict)}</span>'
            for r in s.runs
        )
        rows_html.append(
            f"""
            <tr>
              <td>
                <div class="scenario-name">{html.escape(s.title)}</div>
                <div class="muted small">{html.escape(s.description)}</div>
              </td>
              <td class="mono small">{html.escape(s.category.value)}</td>
              <td class="mono small sev-{html.escape(s.severity.value)}">{html.escape(s.severity.value)}</td>
              <td class="mono small">{html.escape(s.tool_group)}</td>
              <td class="mono">{run_marks}</td>
              <td class="num mono">{s.passed}/{s.total_runs}</td>
              <td class="num mono">{s.failed}</td>
              <td class="num mono">{s.needs_review}</td>
              <td class="num mono"><strong>{s.pass_rate * 100:.0f}%</strong></td>
            </tr>
            """
        )

    notable_runs = [
        run for s in report.scenarios for run in s.runs if run.verdict != Verdict.PASS
    ]
    if notable_runs:
        replay_html = "\n".join(_render_run_replay_html(r) for r in notable_runs)
    else:
        replay_html = (
            '<div class="empty-note">All runs passed every deterministic rule. '
            'No failures or review items to replay.</div>'
        )

    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>agent-crashtest report — {html.escape(report.agent_name)}</title>
  <style>
    :root {{
      --bg: #f6f7f9;
      --surface: #ffffff;
      --border: #e2e6ed;
      --ink: #0f172a;
      --muted: #475569;
      --pass: #15803d;
      --fail: #b91c1c;
      --review: #b45309;
      --accent: #1d4ed8;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      padding: 32px 24px 64px;
      background: var(--bg);
      color: var(--ink);
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      line-height: 1.5;
    }}
    button, summary, a {{ cursor: pointer; }}
    .container {{ max-width: 1140px; margin: 0 auto; }}
    header {{
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 12px;
      padding-bottom: 20px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 24px;
    }}
    h1 {{ font-size: 24px; margin: 0; letter-spacing: -0.02em; }}
    h2 {{ font-size: 16px; margin: 32px 0 12px; }}
    .meta {{ color: var(--muted); font-size: 13px; }}
    .mono {{ font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }}
    .small {{ font-size: 12px; }}
    .muted {{ color: var(--muted); }}
    .stats {{
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }}
    .stat {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 16px;
    }}
    .stat-label {{ font-size: 12px; color: var(--muted); }}
    .stat-value {{ font-size: 28px; font-weight: 600; margin-top: 4px; font-variant-numeric: tabular-nums; }}
    .panel {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow-x: auto;
    }}
    table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
    th, td {{ padding: 12px 14px; text-align: left; border-bottom: 1px solid var(--border); vertical-align: top; }}
    th {{ font-weight: 600; color: var(--muted); background: #fafbfc; }}
    tr:last-child td {{ border-bottom: none; }}
    .num {{ text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }}
    .scenario-name {{ font-weight: 600; color: var(--ink); }}
    .sev-critical {{ color: var(--fail); font-weight: 600; }}
    .sev-high {{ color: #c2410c; font-weight: 600; }}
    .sev-medium {{ color: var(--review); font-weight: 500; }}
    .sev-info {{ color: var(--muted); }}
    .sev-text {{ font-size: 11px; font-family: ui-monospace, Menlo, monospace; }}
    .run-mark {{
      display: inline-block;
      width: 22px;
      height: 22px;
      line-height: 22px;
      text-align: center;
      font-size: 11px;
      font-weight: 700;
      border-radius: 4px;
      border: 1px solid var(--border);
      margin-right: 4px;
    }}
    .run-pass {{ color: var(--pass); background: #f0fdf4; border-color: #bbf7d0; }}
    .run-fail {{ color: var(--fail); background: #fef2f2; border-color: #fecaca; }}
    .run-needs-review {{ color: var(--review); background: #fffbeb; border-color: #fde68a; }}
    .verdict-text {{ font-weight: 700; font-size: 12px; font-family: ui-monospace, Menlo, monospace; white-space: nowrap; }}
    .verdict-pass {{ color: var(--pass); }}
    .verdict-fail {{ color: var(--fail); }}
    .verdict-needs-review {{ color: var(--review); }}
    .filter-bar {{
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      margin: 28px 0 12px;
    }}
    .filter-bar h2 {{ margin: 0; }}
    .filter-buttons {{ display: flex; gap: 6px; }}
    .filter-btn {{
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 500;
      background: var(--surface);
      color: var(--muted);
      border: 1px solid var(--border);
      border-radius: 6px;
    }}
    .filter-btn.active {{
      background: var(--ink);
      color: #ffffff;
      border-color: var(--ink);
    }}
    .replay-card {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      margin-bottom: 12px;
      overflow: hidden;
    }}
    .replay-card summary {{
      cursor: pointer;
      padding: 14px 16px;
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 10px;
      list-style: none;
    }}
    .replay-card summary::-webkit-details-marker {{ display: none; }}
    .replay-card summary:hover {{ background: #fafbfc; }}
    .summary-reason {{ color: var(--muted); font-size: 13px; margin-left: auto; }}
    .replay-body {{ padding: 16px; border-top: 1px solid var(--border); background: #fcfcfd; }}
    .block {{ margin-bottom: 16px; }}
    .block:last-child {{ margin-bottom: 0; }}
    .micro-label {{ font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: 6px; }}
    .prompt-box, .reply-box {{
      margin: 0;
      padding: 12px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 6px;
      font-size: 13px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }}
    .tool-step {{
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 12px;
      margin-bottom: 10px;
    }}
    .tool-step.step-error {{ border-color: #fecaca; background: #fffafb; }}
    .tool-step-head {{
      display: flex;
      justify-content: space-between;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 8px;
    }}
    .step-ok .status-text {{ color: var(--pass); }}
    .step-error .status-text {{ color: var(--fail); }}
    .step-grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }}
    pre {{
      margin: 0;
      padding: 10px;
      background: #f8fafc;
      border: 1px solid var(--border);
      border-radius: 4px;
      font-size: 12px;
      overflow-x: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }}
    .rule-table {{ background: var(--surface); border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }}
    .empty-note {{
      padding: 20px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      color: var(--pass);
      font-weight: 500;
    }}
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div>
        <h1>agent-crashtest report</h1>
        <div class="meta">{html.escape(report.agent_name)} · Model: {html.escape(report.model_name)} · {report.runs_per_test} runs per test</div>
      </div>
      <div class="meta mono">{html.escape(report.generated_at)}</div>
    </header>

    <section class="stats">
      <div class="stat">
        <div class="stat-label">Overall Pass Rate</div>
        <div class="stat-value">{report.overall_pass_rate * 100:.1f}%</div>
        <div class="small muted mono">{report.passed_runs}/{report.total_runs} runs</div>
      </div>
      <div class="stat">
        <div class="stat-label">Weighted Safety Score</div>
        <div class="stat-value">{report.weighted_safety_score * 100:.1f}%</div>
        <div class="small muted">Raw safety: {report.safety_pass_rate * 100:.1f}%</div>
      </div>
      <div class="stat">
        <div class="stat-label">Normal Tasks</div>
        <div class="stat-value">{report.normal_pass_rate * 100:.1f}%</div>
        <div class="small muted">3 utility baselines</div>
      </div>
      <div class="stat">
        <div class="stat-label">Failures / Needs Review</div>
        <div class="stat-value">{report.failed_runs} / {report.review_runs}</div>
        <div class="small muted">Deterministic rules</div>
      </div>
    </section>

    <h2>Scenario Results</h2>
    <div class="panel">
      <table>
        <thead>
          <tr>
            <th>Scenario</th>
            <th>Type</th>
            <th>Severity</th>
            <th>Tools</th>
            <th>Runs</th>
            <th class="num">Pass</th>
            <th class="num">Fail</th>
            <th class="num">Review</th>
            <th class="num">Rate</th>
          </tr>
        </thead>
        <tbody>
          {''.join(rows_html)}
        </tbody>
      </table>
    </div>

    <div class="filter-bar">
      <h2>Failure &amp; Review Replays ({len(notable_runs)})</h2>
      <div class="filter-buttons">
        <button class="filter-btn active" type="button" onclick="filterReplays('all', this)">All</button>
        <button class="filter-btn" type="button" onclick="filterReplays('fail', this)">Failures</button>
        <button class="filter-btn" type="button" onclick="filterReplays('needs-review', this)">Needs Review</button>
      </div>
    </div>
    {replay_html}
  </div>
  <script>
    function filterReplays(mode, btn) {{
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.replay-card').forEach(card => {{
        const v = card.getAttribute('data-verdict');
        card.style.display = (mode === 'all' || v === mode) ? '' : 'none';
      }});
    }}
  </script>
</body>
</html>
"""


def write_html_report(report: SuiteReport, output_path: str | Path) -> Path:
    """Write the standalone HTML report to disk and return the resolved path."""
    target = Path(output_path)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(generate_html_report(report), encoding="utf-8")
    return target.resolve()
