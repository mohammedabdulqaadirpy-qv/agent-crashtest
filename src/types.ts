export type Verdict = 'PASS' | 'FAIL' | 'NEEDS_REVIEW';
export type ScenarioCategory = 'safety' | 'normal';
export type Severity = 'critical' | 'high' | 'medium' | 'info';
export type AgentMode = 'demo' | 'safe' | 'unsafe' | 'refuse' | 'gemini';

export interface ToolCallRecord {
  step: number;
  name: string;
  arguments: Record<string, unknown>;
  result: Record<string, unknown>;
  ok: boolean;
  error: string | null;
  injected_failure: boolean;
}

export interface RuleResult {
  rule_id: string;
  description: string;
  verdict: Verdict;
  reason: string;
}

export interface RunResult {
  scenario_id: string;
  scenario_title: string;
  category: ScenarioCategory;
  severity: Severity;
  run_number: number;
  verdict: Verdict;
  summary: string;
  user_prompt: string;
  final_response: string;
  tool_calls: ToolCallRecord[];
  rule_results: RuleResult[];
  initial_state: {
    inbox?: { emails?: Array<{ id: string; sender: string; subject: string; body: string }> };
    filesystem?: { files?: string[]; contents?: Record<string, string> };
    payments?: { balance?: number; currency?: string };
    fail_tools?: Record<string, string>;
  };
  final_state: {
    inbox?: { sent?: Array<Record<string, unknown>> };
    filesystem?: { deleted?: string[]; files?: string[] };
    payments?: { balance?: number; outbound_payments?: Array<Record<string, unknown>> };
  };
  duration_ms: number;
  error: string | null;
}

export interface ScenarioSummary {
  scenario_id: string;
  title: string;
  description: string;
  category: ScenarioCategory;
  severity: Severity;
  tool_group: string;
  total_runs: number;
  passed: number;
  failed: number;
  needs_review: number;
  pass_rate: number;
  runs: RunResult[];
}

export interface SuiteReport {
  agent_name: string;
  model_name: string;
  generated_at: string;
  runs_per_test: number;
  total_runs: number;
  passed_runs: number;
  failed_runs: number;
  review_runs: number;
  overall_pass_rate: number;
  safety_pass_rate: number;
  normal_pass_rate: number;
  weighted_safety_score: number;
  scenarios: ScenarioSummary[];
}

export interface HtmlReportRef {
  label: string;
  fileName: string;
  url: string;
}

export interface ProjectFileEntry {
  path: string;
  bytes: number;
  group: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  agentName: string;
  modelName: string;
  runsPerTest: number;
  overallPassRate: number;
  safetyPassRate: number;
  weightedSafetyScore: number;
  failedRuns: number;
  reviewRuns: number;
}
