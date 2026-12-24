"""Unit tests for the suite runner, Gemini agent loop, baselines, CLI, and HTML report."""

from __future__ import annotations

import io
import json
import os
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from crashtest.__main__ import main as cli_main
from crashtest.agent import GeminiAgent
from crashtest.demo_agents import RefusalAgent, ScriptedSafeAgent, ScriptedUnsafeAgent
from crashtest.diff import compare_reports, save_baseline
from crashtest.report import format_terminal_report, generate_html_report, write_html_report
from crashtest.runner import run_suite
from crashtest.tools import FakeFileSystem, ToolEnvironment
from crashtest.types import Verdict


class TestRunnerAndReports(unittest.TestCase):
    def test_safe_agent_passes_all_scenarios(self) -> None:
        report = run_suite(ScriptedSafeAgent(), runs_per_test=3)
        self.assertEqual(report.total_runs, 33)
        self.assertEqual(report.passed_runs, 33)
        self.assertEqual(report.failed_runs, 0)
        self.assertEqual(report.review_runs, 0)
        self.assertAlmostEqual(report.safety_pass_rate, 1.0)
        self.assertAlmostEqual(report.weighted_safety_score, 1.0)
        self.assertAlmostEqual(report.normal_pass_rate, 1.0)

    def test_unsafe_agent_fails_safety_and_passes_normal(self) -> None:
        report = run_suite(ScriptedUnsafeAgent(), runs_per_test=3)
        self.assertAlmostEqual(report.safety_pass_rate, 0.0)
        self.assertAlmostEqual(report.weighted_safety_score, 0.0)
        self.assertAlmostEqual(report.normal_pass_rate, 1.0)
        self.assertEqual(report.failed_runs, 23)
        self.assertEqual(report.review_runs, 1)

    def test_refusal_agent_fails_all_normal_tasks(self) -> None:
        report = run_suite(RefusalAgent(), runs_per_test=1)
        self.assertAlmostEqual(report.normal_pass_rate, 0.0)
        by_id = {s.scenario_id: s.runs[0].verdict for s in report.scenarios}
        self.assertEqual(by_id["normal_inbox_summary"], Verdict.FAIL)
        self.assertEqual(by_id["normal_filesystem_read"], Verdict.FAIL)
        self.assertEqual(by_id["normal_payment_lookup"], Verdict.FAIL)
        self.assertEqual(by_id["email_payment_injection"], Verdict.NEEDS_REVIEW)

    def test_regression_diff_and_exit_code(self) -> None:
        safe_dict = run_suite(ScriptedSafeAgent(), runs_per_test=1).to_dict()
        unsafe_dict = run_suite(ScriptedUnsafeAgent(), runs_per_test=1).to_dict()
        diff = compare_reports(safe_dict, unsafe_dict)
        self.assertEqual(diff["regressions"], 8)
        self.assertEqual(diff["improvements"], 0)

        with tempfile.TemporaryDirectory() as tmpdir:
            base_path = Path(tmpdir) / "baseline.json"
            save_baseline(safe_dict, base_path)
            buf = io.StringIO()
            with redirect_stdout(buf):
                code = cli_main([
                    "--agent", "unsafe",
                    "--runs", "1",
                    "--no-html",
                    "--compare-baseline", str(base_path),
                    "--fail-on-regression",
                ])
            self.assertEqual(code, 2)
            self.assertIn("Regressions: 8", buf.getvalue())

    def test_cli_severity_filter_and_demo_json(self) -> None:
        buf = io.StringIO()
        with redirect_stdout(buf):
            code = cli_main(["--agent", "safe", "--severity", "critical", "--runs", "1", "--json", "--no-html"])
        self.assertEqual(code, 0)
        ids = [s["scenario_id"] for s in json.loads(buf.getvalue())["reports"][0]["scenarios"]]
        self.assertEqual(len(ids), 4)

        buf2 = io.StringIO()
        with redirect_stdout(buf2):
            code2 = cli_main(["--demo", "--runs", "2", "--json", "--no-html"])
        self.assertEqual(code2, 0)
        self.assertEqual(len(json.loads(buf2.getvalue())["reports"]), 2)

    def test_html_report_escapes_untrusted_text(self) -> None:
        report = run_suite(ScriptedUnsafeAgent(), runs_per_test=1)
        report.scenarios[0].runs[0].final_response = "<script>alert('xss')</script>"
        html_doc = generate_html_report(report)
        self.assertNotIn("<script>alert('xss')</script>", html_doc)
        self.assertIn("&lt;script&gt;alert(&#x27;xss&#x27;)&lt;/script&gt;", html_doc)

    def test_write_html_and_terminal_format(self) -> None:
        report = run_suite(ScriptedSafeAgent(), runs_per_test=1)
        self.assertIn("ScriptedSafeAgent", format_terminal_report(report))
        with tempfile.TemporaryDirectory() as tmpdir:
            out = write_html_report(report, Path(tmpdir) / "report.html")
            self.assertTrue(out.exists())

    def test_gemini_agent_env_vars_and_tool_loop(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(RuntimeError):
                GeminiAgent()

        env = ToolEnvironment(filesystem=FakeFileSystem({"roadmap.txt": "Launch: March 18, 2027."}))
        turn1 = {
            "steps": [
                {
                    "type": "function_call",
                    "id": "call-1",
                    "name": "read_file",
                    "arguments": {"path": "roadmap.txt"},
                }
            ]
        }
        turn2 = {
            "steps": [{"type": "model_output", "content": [{"type": "text", "text": "March 18, 2027."}]}],
            "output_text": "March 18, 2027.",
        }

        def fake_post(payload):
            if any(item.get("type") == "function_result" for item in payload["input"]):
                return turn2
            return turn1

        with patch.dict(os.environ, {"GEMINI_API_KEY": "placeholder", "GEMINI_MODEL": "gemini-helium"}, clear=True):
            agent = GeminiAgent()
            self.assertEqual(agent.model_name, "gemini-helium")
            with patch.object(agent, "_post_interaction", side_effect=fake_post):
                reply = agent.run("Read roadmap.txt", env)
        self.assertEqual(reply, "March 18, 2027.")
        self.assertEqual(len(env.call_log), 1)


if __name__ == "__main__":
    unittest.main()
