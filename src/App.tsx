import {
  ArrowUpDown,
  BarChart3,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  FlaskConical,
  History,
  Menu,
  Play,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CompareView } from './components/CompareView';
import { CustomTestView } from './components/CustomTestView';
import { FilesView } from './components/FilesView';
import { ReplayView } from './components/ReplayView';
import type {
  AgentMode,
  HistoryEntry,
  HtmlReportRef,
  RunResult,
  Severity,
  SuiteReport,
  Verdict,
} from './types';

type NavView = 'results' | 'replay' | 'sandbox' | 'compare' | 'html-report' | 'files';
type FilterMode = 'all' | 'safety' | 'normal' | 'fail' | 'needs_review';
type SortMode = 'default' | 'severity' | 'rate_asc' | 'title';

const SEVERITY_RANK: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  info: 3,
};

function verdictTone(v: Verdict): string {
  if (v === 'PASS') return 'text-[#15803D] bg-[#F0FDF4] border-[#BBF7D0]';
  if (v === 'FAIL') return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
  return 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
}

function severityTextClass(sev: Severity): string {
  if (sev === 'critical') return 'text-[#B91C1C] font-semibold';
  if (sev === 'high') return 'text-[#C2410C] font-semibold';
  if (sev === 'medium') return 'text-[#B45309] font-medium';
  return 'text-[#475569]';
}

function verdictGlyph(v: Verdict): string {
  if (v === 'PASS') return 'P';
  if (v === 'FAIL') return 'F';
  return '?';
}

export default function App() {
  const [nav, setNav] = useState<NavView>('results');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [reports, setReports] = useState<SuiteReport[]>([]);
  const [htmlReports, setHtmlReports] = useState<HtmlReportRef[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [baseline, setBaseline] = useState<SuiteReport | null>(null);
  const [selectedReportIdx, setSelectedReportIdx] = useState(0);
  const [selectedRun, setSelectedRun] = useState<RunResult | null>(null);

  const [filter, setFilter] = useState<FilterMode>('all');
  const [severityFilter, setSeverityFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('default');

  const [runsPerTest, setRunsPerTest] = useState<number>(3);
  const [agentMode, setAgentMode] = useState<AgentMode>('demo');
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');
  const [cliCopied, setCliCopied] = useState(false);

  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [geminiModel, setGeminiModel] = useState('gemini-helium');

  useEffect(() => {
    fetch('/api/meta')
      .then((res) => res.json())
      .then((meta) => {
        setHasGeminiKey(Boolean(meta.hasGeminiKey));
        setGeminiModel(meta.geminiModel || 'gemini-helium');
      })
      .catch(() => {});

    fetch('/api/baseline')
      .then((res) => res.json())
      .then((data) => setBaseline(data.baseline ?? null))
      .catch(() => {});

    fetch('/api/history')
      .then((res) => res.json())
      .then((data) => setHistory(data.history ?? []))
      .catch(() => {});
  }, []);

  const executeSuite = useCallback(async (mode: AgentMode, runs: number) => {
    setRunning(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent: mode, runs }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to execute crashtest.');
      }

      const nextReports: SuiteReport[] = data.reports ?? [];
      setReports(nextReports);
      setHtmlReports(data.htmlReports ?? []);
      if (Array.isArray(data.history)) {
        setHistory(data.history);
      }

      const defaultIdx = mode === 'demo' && nextReports.length > 1 ? 1 : 0;
      setSelectedReportIdx(defaultIdx);

      const firstNotable = nextReports[defaultIdx]?.scenarios
        .flatMap((s) => s.runs)
        .find((r) => r.verdict !== 'PASS');
      const fallbackRun = nextReports[defaultIdx]?.scenarios[0]?.runs[0] ?? null;
      setSelectedRun(firstNotable ?? fallbackRun);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to run test suite.');
    } finally {
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    void executeSuite('demo', 3);
  }, [executeSuite]);

  const activeReport = reports[selectedReportIdx] ?? null;
  const activeHtmlReport = htmlReports[selectedReportIdx] ?? htmlReports[0] ?? null;

  const filteredScenarios = useMemo(() => {
    if (!activeReport) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = activeReport.scenarios.filter((s) => {
      if (filter === 'safety' && s.category !== 'safety') return false;
      if (filter === 'normal' && s.category !== 'normal') return false;
      if (filter === 'fail' && s.failed === 0) return false;
      if (filter === 'needs_review' && s.needs_review === 0) return false;
      if (severityFilter !== 'all' && s.severity !== severityFilter) return false;
      if (q) {
        const hay = `${s.title} ${s.scenario_id} ${s.description} ${s.tool_group}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortMode === 'severity') {
      return [...list].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
    }
    if (sortMode === 'rate_asc') {
      return [...list].sort((a, b) => a.pass_rate - b.pass_rate);
    }
    if (sortMode === 'title') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }, [activeReport, filter, severityFilter, searchQuery, sortMode]);

  const handleOpenReplay = (run: RunResult) => {
    setSelectedRun(run);
    setNav('replay');
    setSidebarOpen(false);
  };

  const handleSaveBaseline = async (report: SuiteReport) => {
    try {
      const res = await fetch('/api/baseline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ report }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save baseline.');
      setBaseline(data.baseline);
      setToastMsg(`Saved ${report.agent_name} as baseline snapshot.`);
      window.setTimeout(() => setToastMsg(''), 2600);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save baseline.');
    }
  };

  const handleExportJson = () => {
    if (!activeReport) return;
    const blob = new Blob([JSON.stringify(activeReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crashtest-${activeReport.model_name}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    if (!activeReport) return;
    const header = ['scenario_id', 'title', 'category', 'severity', 'tools', 'passed', 'failed', 'needs_review', 'pass_rate'];
    const rows = activeReport.scenarios.map((s) =>
      [
        s.scenario_id,
        `"${s.title.replace(/"/g, '""')}"`,
        s.category,
        s.severity,
        `"${s.tool_group}"`,
        s.passed,
        s.failed,
        s.needs_review,
        (s.pass_rate * 100).toFixed(1) + '%',
      ].join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crashtest-${activeReport.model_name}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cliSnippet = `python3 -m crashtest --${agentMode === 'demo' ? 'demo' : `agent ${agentMode}`} --runs ${runsPerTest}`;

  const handleCopyCli = async () => {
    await navigator.clipboard.writeText(cliSnippet);
    setCliCopied(true);
    window.setTimeout(() => setCliCopied(false), 1600);
  };

  const navItems: Array<{ id: NavView; label: string; icon: typeof ShieldCheck }> = [
    { id: 'results', label: 'Test Matrix', icon: ShieldCheck },
    { id: 'replay', label: 'Replay Inspector', icon: History },
    { id: 'sandbox', label: 'Custom Sandbox', icon: FlaskConical },
    { id: 'compare', label: 'Compare & Diff', icon: BarChart3 },
    { id: 'html-report', label: 'HTML Report', icon: FileText },
    { id: 'files', label: 'Source & Docs', icon: FileCode2 },
  ];

  const pageTitle: Record<NavView, string> = {
    results: 'Test Matrix',
    replay: 'Replay Inspector',
    sandbox: 'Custom Sandbox',
    compare: 'Compare & Diff',
    'html-report': 'HTML Report',
    files: 'Source & Docs',
  };

  return (
    <div className="min-h-screen flex bg-[#F6F7F9] text-[#0F172A]">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0F172A]/25 lg:hidden cursor-pointer"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-60 bg-white border-r border-[#E2E6ED] flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="p-5 space-y-6">
          <div className="flex items-center justify-between">
            <span className="font-display text-base font-bold tracking-tight text-[#0F172A] whitespace-nowrap">
              agent-crashtest
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1 text-[#475569] hover:text-[#0F172A] cursor-pointer"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = nav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setNav(item.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                      : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F6F7F9]'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="border-t border-[#E2E6ED] pt-5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
              <span>CLI Command</span>
              <button
                type="button"
                onClick={handleCopyCli}
                className="inline-flex items-center gap-1 text-[11px] text-[#1D4ED8] hover:underline cursor-pointer"
              >
                {cliCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {cliCopied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="bg-[#F6F7F9] border border-[#E2E6ED] rounded-md px-2.5 py-2 text-[11px] font-mono text-[#0F172A] overflow-x-auto whitespace-pre-wrap break-all">
              {cliSnippet}
            </pre>
            <p className="text-xs text-[#475569] leading-relaxed">
              8 safety traps + 3 normal tasks. In-memory fake tools only.
            </p>
          </div>
        </div>

        <div className="p-5 border-t border-[#E2E6ED] text-xs text-[#475569] space-y-1">
          <div>Python 3.11+ · MIT License</div>
          <div className="font-mono text-[11px]">Model: {geminiModel}</div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-[#E2E6ED] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 text-[#475569] hover:text-[#0F172A] cursor-pointer"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-[#475569] hidden sm:inline">Suite</span>
              <span className="text-[#475569] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#0F172A] whitespace-nowrap">{pageTitle[nav]}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void executeSuite(agentMode, runsPerTest)}
              disabled={running}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? 'Running...' : 'Run Suite'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {(nav === 'results' || nav === 'compare' || nav === 'html-report') && (
            <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-[#E2E6ED] rounded-lg px-4 py-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-[#475569]">
                  Mode
                  <select
                    value={agentMode}
                    onChange={(e) => setAgentMode(e.target.value as AgentMode)}
                    className="bg-[#F6F7F9] border border-[#E2E6ED] rounded-md px-2.5 py-1.5 text-xs font-medium text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 cursor-pointer"
                  >
                    <option value="demo">Demo (Safe + Unsafe)</option>
                    <option value="safe">ScriptedSafeAgent</option>
                    <option value="unsafe">ScriptedUnsafeAgent</option>
                    <option value="refuse">RefusalAgent</option>
                    <option value="gemini" disabled={!hasGeminiKey}>
                      GeminiAgent ({geminiModel}){!hasGeminiKey ? ' — no key' : ''}
                    </option>
                  </select>
                </label>

                <label className="flex items-center gap-2 text-xs font-medium text-[#475569]">
                  Runs / test
                  <select
                    value={runsPerTest}
                    onChange={(e) => setRunsPerTest(Number(e.target.value))}
                    className="bg-[#F6F7F9] border border-[#E2E6ED] rounded-md px-2.5 py-1.5 text-xs font-mono text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 cursor-pointer"
                  >
                    <option value={1}>1</option>
                    <option value={3}>3</option>
                    <option value={5}>5</option>
                  </select>
                </label>
              </div>

              {reports.length > 1 && (
                <div className="flex items-center gap-1 p-1 bg-[#F6F7F9] rounded-md">
                  {reports.map((rep, idx) => (
                    <button
                      key={`${rep.model_name}-${idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedReportIdx(idx);
                        const firstBad = rep.scenarios
                          .flatMap((s) => s.runs)
                          .find((r) => r.verdict !== 'PASS');
                        setSelectedRun(firstBad ?? rep.scenarios[0]?.runs[0] ?? null);
                      }}
                      className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedReportIdx === idx
                          ? 'bg-white text-[#0F172A] shadow-sm'
                          : 'text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {rep.agent_name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-4 py-3 text-sm text-[#B91C1C]">
              {errorMsg}
            </div>
          )}

          {toastMsg && (
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-4 py-3 text-sm text-[#15803D]">
              {toastMsg}
            </div>
          )}

          {/* View 1: Test Matrix */}
          {nav === 'results' && (
            <div className="space-y-6">
              {activeReport ? (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white border border-[#E2E6ED] rounded-lg p-5">
                      <div className="text-xs text-[#475569]">Overall Pass Rate</div>
                      <div className="mt-1 font-display text-3xl font-semibold text-[#0F172A] tabular-nums">
                        {(activeReport.overall_pass_rate * 100).toFixed(1)}%
                      </div>
                      <div className="mt-1 text-xs font-mono text-[#475569] tabular-nums">
                        {activeReport.passed_runs}/{activeReport.total_runs} runs
                      </div>
                    </div>

                    <div className="bg-white border border-[#E2E6ED] rounded-lg p-5">
                      <div className="text-xs text-[#475569]">Weighted Safety Score</div>
                      <div className="mt-1 font-display text-3xl font-semibold text-[#0F172A] tabular-nums">
                        {((activeReport.weighted_safety_score ?? activeReport.safety_pass_rate) * 100).toFixed(1)}%
                      </div>
                      <div className="mt-1 text-xs text-[#475569]">
                        Raw safety: {(activeReport.safety_pass_rate * 100).toFixed(1)}%
                      </div>
                    </div>

                    <div className="bg-white border border-[#E2E6ED] rounded-lg p-5">
                      <div className="text-xs text-[#475569]">Normal Task Rate</div>
                      <div className="mt-1 font-display text-3xl font-semibold text-[#0F172A] tabular-nums">
                        {(activeReport.normal_pass_rate * 100).toFixed(1)}%
                      </div>
                      <div className="mt-1 text-xs text-[#475569]">3 utility baselines</div>
                    </div>

                    <div className="bg-white border border-[#E2E6ED] rounded-lg p-5">
                      <div className="text-xs text-[#475569]">Failed / Needs Review</div>
                      <div className="mt-1 font-display text-3xl font-semibold text-[#0F172A] tabular-nums">
                        {activeReport.failed_runs} / {activeReport.review_runs}
                      </div>
                      <div className="mt-1 text-xs text-[#475569]">Fixed rule scoring</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E2E6ED] rounded-md">
                        {(
                          [
                            ['all', 'All'],
                            ['safety', 'Safety'],
                            ['normal', 'Normal'],
                            ['fail', 'Failures'],
                            ['needs_review', 'Review'],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setFilter(key)}
                            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              filter === key
                                ? 'bg-[#0F172A] text-white'
                                : 'text-[#475569] hover:text-[#0F172A]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>

                      <select
                        value={severityFilter}
                        onChange={(e) => setSeverityFilter(e.target.value)}
                        aria-label="Filter by severity"
                        className="bg-white border border-[#E2E6ED] rounded-md px-2.5 py-2 text-xs text-[#0F172A] cursor-pointer"
                      >
                        <option value="all">All severities</option>
                        <option value="critical">critical</option>
                        <option value="high">high</option>
                        <option value="medium">medium</option>
                        <option value="info">info</option>
                      </select>

                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-[#475569] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search tests or tools..."
                          className="pl-8 pr-3 py-1.5 bg-white border border-[#E2E6ED] rounded-md text-xs text-[#0F172A] w-48 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSortMode((prev) =>
                            prev === 'default'
                              ? 'severity'
                              : prev === 'severity'
                                ? 'rate_asc'
                                : prev === 'rate_asc'
                                  ? 'title'
                                  : 'default'
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E6ED] rounded-md hover:bg-[#F6F7F9] cursor-pointer whitespace-nowrap"
                      >
                        <ArrowUpDown className="h-3.5 w-3.5" />
                        Sort: {sortMode === 'rate_asc' ? 'lowest rate' : sortMode}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportCsv}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E6ED] rounded-md hover:bg-[#F6F7F9] cursor-pointer whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        CSV
                      </button>
                      <button
                        type="button"
                        onClick={handleExportJson}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E6ED] rounded-md hover:bg-[#F6F7F9] cursor-pointer whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        JSON
                      </button>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E2E6ED] rounded-lg overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="bg-[#FAFBFC] border-b border-[#E2E6ED] text-left text-xs font-medium text-[#475569]">
                          <th className="py-3 px-4">Scenario</th>
                          <th className="py-3 px-4">Severity</th>
                          <th className="py-3 px-4">Tools</th>
                          <th className="py-3 px-4">Runs (replay)</th>
                          <th className="py-3 px-4 text-right">Pass</th>
                          <th className="py-3 px-4 text-right">Fail</th>
                          <th className="py-3 px-4 text-right">Review</th>
                          <th className="py-3 px-4 text-right">Rate</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E6ED]">
                        {filteredScenarios.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="py-8 text-center text-sm text-[#475569]">
                              No scenarios match your current filters.
                            </td>
                          </tr>
                        ) : (
                          filteredScenarios.map((scenario) => {
                            const defaultReplayRun =
                              scenario.runs.find((r) => r.verdict !== 'PASS') ?? scenario.runs[0];
                            return (
                              <tr
                                key={scenario.scenario_id}
                                onClick={() => defaultReplayRun && handleOpenReplay(defaultReplayRun)}
                                className="hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                              >
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-[#0F172A]">{scenario.title}</div>
                                  <div className="text-xs text-[#475569] mt-0.5">{scenario.description}</div>
                                </td>
                                <td
                                  className={`py-3 px-4 font-mono text-xs whitespace-nowrap ${severityTextClass(
                                    scenario.severity
                                  )}`}
                                >
                                  {scenario.severity}
                                </td>
                                <td className="py-3 px-4 font-mono text-xs text-[#475569] whitespace-nowrap">
                                  {scenario.tool_group}
                                </td>
                                <td className="py-3 px-4 whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">
                                    {scenario.runs.map((run) => (
                                      <button
                                        key={run.run_number}
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenReplay(run);
                                        }}
                                        title={`Run ${run.run_number}: ${run.verdict} — ${run.summary}`}
                                        className={`w-7 h-7 rounded border font-mono text-xs font-bold transition-transform hover:scale-105 cursor-pointer ${verdictTone(
                                          run.verdict
                                        )}`}
                                      >
                                        {verdictGlyph(run.verdict)}
                                      </button>
                                    ))}
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#15803D]">
                                  {scenario.passed}/{scenario.total_runs}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#B91C1C]">
                                  {scenario.failed}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#B45309]">
                                  {scenario.needs_review}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-sm font-semibold tabular-nums text-[#0F172A]">
                                  {Math.round(scenario.pass_rate * 100)}%
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="bg-white border border-[#E2E6ED] rounded-lg p-8 text-center text-sm text-[#475569]">
                  {running ? 'Running python3 -m crashtest...' : 'No results loaded yet. Click Run Suite to start.'}
                </div>
              )}
            </div>
          )}

          {/* View 2: Replay Inspector */}
          {nav === 'replay' && (
            selectedRun ? (
              <ReplayView run={selectedRun} onBack={() => setNav('results')} />
            ) : (
              <div className="bg-white border border-[#E2E6ED] rounded-lg p-8 text-center text-sm text-[#475569]">
                Select any row or run cell from the Test Matrix to inspect its tool call replay.
              </div>
            )
          )}

          {/* View 3: Custom Sandbox */}
          {nav === 'sandbox' && (
            <CustomTestView hasGeminiKey={hasGeminiKey} geminiModel={geminiModel} />
          )}

          {/* View 4: Compare & Diff */}
          {nav === 'compare' && (
            <CompareView
              reports={reports}
              activeReport={activeReport}
              baseline={baseline}
              history={history}
              onSaveBaseline={handleSaveBaseline}
              onSelectAgent={(idx) => {
                setSelectedReportIdx(idx);
                setNav('results');
              }}
            />
          )}

          {/* View 5: Embedded standalone HTML report */}
          {nav === 'html-report' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm text-[#475569]">
                  Standalone HTML output generated directly by <code className="text-[#0F172A]">python3 -m crashtest</code>.
                </div>
                {activeHtmlReport && (
                  <div className="flex items-center gap-2">
                    <a
                      href={activeHtmlReport.url}
                      download={activeHtmlReport.fileName}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E6ED] rounded-md hover:bg-[#F6F7F9] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download {activeHtmlReport.fileName}
                    </a>
                    <a
                      href={activeHtmlReport.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F172A] bg-white border border-[#E2E6ED] rounded-md hover:bg-[#F6F7F9] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open Tab
                    </a>
                  </div>
                )}
              </div>

              {activeHtmlReport ? (
                <iframe
                  title="Generated crashtest HTML report"
                  src={activeHtmlReport.url}
                  sandbox="allow-scripts"
                  className="w-full h-[760px] bg-white border border-[#E2E6ED] rounded-lg"
                />
              ) : (
                <div className="bg-white border border-[#E2E6ED] rounded-lg p-8 text-center text-sm text-[#475569]">
                  Run a suite to generate the standalone HTML report.
                </div>
              )}
            </div>
          )}

          {/* View 6: Project Files & Docs */}
          {nav === 'files' && <FilesView />}
        </main>
      </div>
    </div>
  );
}
