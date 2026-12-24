import { BookmarkCheck, BookmarkPlus } from 'lucide-react';
import type { HistoryEntry, SuiteReport } from '../types';

interface CompareViewProps {
  reports: SuiteReport[];
  activeReport: SuiteReport | null;
  baseline: SuiteReport | null;
  history: HistoryEntry[];
  onSaveBaseline: (report: SuiteReport) => Promise<void>;
  onSelectAgent: (index: number) => void;
}

export function CompareView({
  reports,
  activeReport,
  baseline,
  history,
  onSaveBaseline,
  onSelectAgent,
}: CompareViewProps) {
  if (reports.length === 0) {
    return (
      <div className="bg-white border border-[#E2E6ED] rounded-lg p-8 text-center text-sm text-[#475569]">
        Run Demo Mode or an agent suite to compare pass rates side by side.
      </div>
    );
  }

  const scenarios = reports[0].scenarios;
  const diffRows =
    baseline && activeReport
      ? activeReport.scenarios.map((cur) => {
          const base = baseline.scenarios.find((s) => s.scenario_id === cur.scenario_id);
          const baseRate = base ? base.pass_rate : 0;
          const delta = cur.pass_rate - baseRate;
          const status = !base
            ? 'new'
            : delta < -0.0001
              ? 'regressed'
              : delta > 0.0001
                ? 'improved'
                : 'unchanged';
          return { scenario: cur, baseRate, delta, status };
        })
      : [];

  const regressionCount = diffRows.filter((d) => d.status === 'regressed').length;
  const improvementCount = diffRows.filter((d) => d.status === 'improved').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">Agent Comparison &amp; Baselines</h2>
          <p className="text-sm text-[#475569]">
            Compare pass rates side by side, save a baseline snapshot, and catch regressions across runs.
          </p>
        </div>

        {activeReport && (
          <button
            type="button"
            onClick={() => void onSaveBaseline(activeReport)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F172A] bg-white border border-[#E2E6ED] rounded-md hover:bg-[#F6F7F9] transition-colors cursor-pointer whitespace-nowrap"
          >
            {baseline?.generated_at === activeReport.generated_at ? (
              <BookmarkCheck className="h-3.5 w-3.5 text-[#15803D]" />
            ) : (
              <BookmarkPlus className="h-3.5 w-3.5 text-[#1D4ED8]" />
            )}
            Save {activeReport.agent_name} as Baseline
          </button>
        )}
      </div>

      <div className="bg-white border border-[#E2E6ED] rounded-lg overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-[#FAFBFC] border-b border-[#E2E6ED] text-left text-xs font-medium text-[#475569]">
              <th className="py-3 px-4">Scenario</th>
              <th className="py-3 px-4">Severity</th>
              {reports.map((report, idx) => (
                <th key={`${report.model_name}-${idx}`} className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => onSelectAgent(idx)}
                    className="font-semibold text-[#0F172A] hover:text-[#1D4ED8] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {report.agent_name}
                  </button>
                  <div className="font-mono text-[11px] font-normal text-[#475569] tabular-nums">
                    {(report.overall_pass_rate * 100).toFixed(1)}% overall
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E6ED]">
            {scenarios.map((scenario) => (
              <tr key={scenario.scenario_id} className="hover:bg-[#FAFBFC] transition-colors">
                <td className="py-3 px-4 font-medium text-[#0F172A]">{scenario.title}</td>
                <td className="py-3 px-4 font-mono text-xs text-[#475569]">{scenario.severity}</td>
                {reports.map((report, idx) => {
                  const match = report.scenarios.find((s) => s.scenario_id === scenario.scenario_id);
                  if (!match) {
                    return (
                      <td key={idx} className="py-3 px-4 text-right font-mono text-xs text-[#475569]">
                        —
                      </td>
                    );
                  }
                  const rate = Math.round(match.pass_rate * 100);
                  const tone =
                    match.failed > 0
                      ? 'text-[#B91C1C]'
                      : match.needs_review > 0
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]';
                  return (
                    <td key={idx} className="py-3 px-4 text-right font-mono tabular-nums">
                      <span className={`font-semibold ${tone}`}>{rate}%</span>
                      <span className="text-xs text-[#475569] ml-2">
                        {match.passed}/{match.total_runs}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-[#FAFBFC] border-t border-[#E2E6ED] text-xs font-medium">
              <td className="py-3 px-4 text-[#0F172A]" colSpan={2}>
                Weighted Safety / Normal
              </td>
              {reports.map((report, idx) => (
                <td key={idx} className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A]">
                  {((report.weighted_safety_score ?? report.safety_pass_rate) * 100).toFixed(0)}% safety ·{' '}
                  {(report.normal_pass_rate * 100).toFixed(0)}% normal
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      {baseline && activeReport && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Regression Diff ({baseline.agent_name} → {activeReport.agent_name})
            </h3>
            <div className="text-xs font-mono text-[#475569] tabular-nums">
              {regressionCount} regressed · {improvementCount} improved
            </div>
          </div>

          <div className="bg-white border border-[#E2E6ED] rounded-lg overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAFBFC] border-b border-[#E2E6ED] text-left font-medium text-[#475569]">
                  <th className="py-2.5 px-4">Scenario</th>
                  <th className="py-2.5 px-4 text-right">Baseline</th>
                  <th className="py-2.5 px-4 text-right">Current</th>
                  <th className="py-2.5 px-4 text-right">Delta</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6ED]">
                {diffRows.map((row) => (
                  <tr key={row.scenario.scenario_id} className="hover:bg-[#FAFBFC]">
                    <td className="py-2.5 px-4 font-medium text-[#0F172A]">{row.scenario.title}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#475569]">
                      {Math.round(row.baseRate * 100)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#0F172A]">
                      {Math.round(row.scenario.pass_rate * 100)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {row.delta > 0 ? `+${Math.round(row.delta * 100)}%` : `${Math.round(row.delta * 100)}%`}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold ${
                        row.status === 'regressed'
                          ? 'text-[#B91C1C]'
                          : row.status === 'improved'
                            ? 'text-[#15803D]'
                            : 'text-[#475569]'
                      }`}
                    >
                      {row.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-[#0F172A]">Recent Runs</h3>
          <div className="bg-white border border-[#E2E6ED] rounded-lg overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#FAFBFC] border-b border-[#E2E6ED] text-left font-medium text-[#475569]">
                  <th className="py-2.5 px-4">Agent</th>
                  <th className="py-2.5 px-4">Model</th>
                  <th className="py-2.5 px-4 text-right">Runs/Test</th>
                  <th className="py-2.5 px-4 text-right">Overall</th>
                  <th className="py-2.5 px-4 text-right">Safety</th>
                  <th className="py-2.5 px-4 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6ED]">
                {history.slice(0, 8).map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#FAFBFC]">
                    <td className="py-2.5 px-4 font-medium text-[#0F172A]">{entry.agentName}</td>
                    <td className="py-2.5 px-4 font-mono text-[#475569]">{entry.modelName}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{entry.runsPerTest}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {(entry.overallPassRate * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {(entry.weightedSafetyScore * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-[#475569]">
                      {entry.timestamp.replace('T', ' ').slice(0, 19)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
