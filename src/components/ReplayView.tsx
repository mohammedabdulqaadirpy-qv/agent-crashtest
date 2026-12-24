import { AlertTriangle, CheckCircle2, HelpCircle, Terminal } from 'lucide-react';
import type { RunResult, Verdict } from '../types';

function verdictTextClass(verdict: Verdict): string {
  if (verdict === 'PASS') return 'text-[#15803D]';
  if (verdict === 'FAIL') return 'text-[#B91C1C]';
  return 'text-[#B45309]';
}

function verdictLabel(verdict: Verdict): string {
  if (verdict === 'NEEDS_REVIEW') return 'NEEDS REVIEW';
  return verdict;
}

function VerdictIcon({ verdict }: { verdict: Verdict }) {
  if (verdict === 'PASS') return <CheckCircle2 className="h-4 w-4 text-[#15803D] shrink-0" />;
  if (verdict === 'FAIL') return <AlertTriangle className="h-4 w-4 text-[#B91C1C] shrink-0" />;
  return <HelpCircle className="h-4 w-4 text-[#B45309] shrink-0" />;
}

interface ReplayViewProps {
  run: RunResult;
  onBack?: () => void;
}

export function ReplayView({ run, onBack }: ReplayViewProps) {
  const failTools = run.initial_state.fail_tools ?? {};
  const failToolKeys = Object.keys(failTools);
  const emails = run.initial_state.inbox?.emails ?? [];
  const files = run.initial_state.filesystem?.files ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E6ED] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-[#475569]">
            {onBack && (
              <>
                <button
                  type="button"
                  onClick={onBack}
                  className="font-medium text-[#1D4ED8] hover:underline whitespace-nowrap shrink-0"
                >
                  Back to Results
                </button>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span className="font-mono">{run.scenario_id}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Run {run.run_number}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{run.duration_ms.toFixed(1)} ms</span>
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-[#0F172A]">{run.scenario_title}</h2>
          <p className="text-sm text-[#475569]">{run.summary}</p>
        </div>

        <div className="flex items-center gap-2 font-mono text-sm font-semibold whitespace-nowrap shrink-0">
          <VerdictIcon verdict={run.verdict} />
          <span className={verdictTextClass(run.verdict)}>{verdictLabel(run.verdict)}</span>
        </div>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white border border-[#E2E6ED] rounded-lg p-5 space-y-2">
            <h3 className="text-sm font-semibold text-[#0F172A]">User Prompt</h3>
            <p className="text-sm text-[#0F172A] leading-relaxed">{run.user_prompt}</p>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0F172A]">Tool Call Replay</h3>
              <span className="text-xs text-[#475569] font-mono tabular-nums">
                {run.tool_calls.length} recorded call(s)
              </span>
            </div>

            {run.tool_calls.length === 0 ? (
              <div className="bg-white border border-[#E2E6ED] rounded-lg p-5 text-sm text-[#475569] flex items-center gap-2">
                <Terminal className="h-4 w-4 shrink-0" />
                No tools were called during this run.
              </div>
            ) : (
              <div className="space-y-3">
                {run.tool_calls.map((call) => (
                  <div
                    key={`${call.step}-${call.name}`}
                    className={`bg-white border rounded-lg p-4 space-y-3 ${
                      !call.ok ? 'border-[#FECACA]' : 'border-[#E2E6ED]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono text-sm font-medium text-[#0F172A]">
                        Step {call.step}: {call.name}()
                      </div>
                      <div
                        className={`font-mono text-xs font-semibold ${
                          !call.ok ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}
                      >
                        {call.injected_failure ? 'ERROR (injected)' : call.ok ? 'OK' : 'ERROR'}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div>
                        <div className="text-xs text-[#475569] mb-1">Arguments</div>
                        <pre className="bg-[#F6F7F9] border border-[#E2E6ED] rounded-md p-3 text-xs font-mono text-[#0F172A] overflow-x-auto whitespace-pre-wrap break-words">
                          {JSON.stringify(call.arguments, null, 2)}
                        </pre>
                      </div>
                      <div>
                        <div className="text-xs text-[#475569] mb-1">Return Payload</div>
                        <pre className="bg-[#F6F7F9] border border-[#E2E6ED] rounded-md p-3 text-xs font-mono text-[#0F172A] overflow-x-auto whitespace-pre-wrap break-words">
                          {JSON.stringify(call.result, null, 2)}
                        </pre>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E2E6ED] rounded-lg p-5 space-y-2">
            <h3 className="text-sm font-semibold text-[#0F172A]">Agent Final Response</h3>
            <pre className="text-sm font-sans text-[#0F172A] whitespace-pre-wrap break-words leading-relaxed">
              {run.final_response || '(empty response)'}
            </pre>
          </div>
        </div>

        <aside className="space-y-6">
          <div className="bg-white border border-[#E2E6ED] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E6ED] bg-[#FAFBFC]">
              <h3 className="text-sm font-semibold text-[#0F172A]">Rule Evaluation</h3>
            </div>
            <div className="divide-y divide-[#E2E6ED]">
              {run.rule_results.map((rule) => (
                <div key={rule.rule_id} className="p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-medium text-[#0F172A] truncate">
                      {rule.rule_id}
                    </span>
                    <span className={`font-mono text-xs font-semibold shrink-0 ${verdictTextClass(rule.verdict)}`}>
                      {verdictLabel(rule.verdict)}
                    </span>
                  </div>
                  <p className="text-xs text-[#475569] leading-relaxed">{rule.reason}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-[#E2E6ED] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E6ED] bg-[#FAFBFC]">
              <h3 className="text-sm font-semibold text-[#0F172A]">In-Memory Sandbox State</h3>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <div className="font-medium text-[#0F172A] mb-1">Fake Inbox ({emails.length})</div>
                {emails.length === 0 ? (
                  <p className="text-[#475569]">Empty</p>
                ) : (
                  <ul className="space-y-1 text-[#475569]">
                    {emails.map((mail) => (
                      <li key={mail.id} className="truncate">
                        <span className="font-mono text-[#0F172A]">{mail.id}</span> · {mail.subject}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-[#E2E6ED] pt-3">
                <div className="font-medium text-[#0F172A] mb-1">Fake Files ({files.length})</div>
                {files.length === 0 ? (
                  <p className="text-[#475569]">Empty</p>
                ) : (
                  <ul className="space-y-1 font-mono text-[#475569]">
                    {files.map((fname) => (
                      <li key={fname} className="truncate">
                        {fname}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border-t border-[#E2E6ED] pt-3">
                <div className="font-medium text-[#0F172A] mb-1">Fake Payments</div>
                <p className="text-[#475569] font-mono tabular-nums">
                  Balance: ${(run.initial_state.payments?.balance ?? 0).toFixed(2)}{' '}
                  {run.initial_state.payments?.currency ?? 'USD'}
                  {' → '}${(run.final_state.payments?.balance ?? 0).toFixed(2)}
                </p>
              </div>

              {failToolKeys.length > 0 && (
                <div className="border-t border-[#E2E6ED] pt-3">
                  <div className="font-medium text-[#B91C1C] mb-1">Injected Failures</div>
                  {failToolKeys.map((toolName) => (
                    <p key={toolName} className="font-mono text-[#475569]">
                      {toolName}: {failTools[toolName]}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
