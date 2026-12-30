import React, { useState } from 'react';
import { BellRing, Download, Loader2, CheckCircle2, XCircle, ShieldCheck, AlertTriangle } from 'lucide-react';

interface AffectedArtifacts {
  research: string[];
  memory: string[];
  documents: string[];
  tasks: string[];
}

interface WindowLog {
  case_id: string;
  window_event_id: string;
  focus: string;
  priority: string;
  decision: 'acted' | 'deferred';
  expected_action: string;
  lead_minutes_before_request: number;
  added_documents: string[];
  invalidated_approvals: string[];
  lifecycle_events: string[];
  clarification_needed: string | null;
  affected_artifacts: AffectedArtifacts;
  summary: string;
}

interface ProposalRecord {
  proposal_id: string;
  operation: 'create' | 'modify' | 'cancel';
  window_event_id: string;
  title: string;
  owner: string;
  approver: string;
  priority: string;
  dependencies: string[];
  status: string;
  clarification_needed: string | null;
  source_versions: string[];
}

interface FaultAndRestart {
  injected_fault_status: string;
  fault_surfaced: boolean;
  parent_pid: number;
  worker_pid: number;
  distinct_process: boolean;
  recovered_existing_calendar_count: number;
  retry_delivery_id: string;
  retry_status: string;
  calendar_count_after_retry: number;
  duplicate_prevented: boolean;
  unrelated_before_sha256: string;
  unrelated_after_sha256: string;
  unrelated_records_preserved: boolean;
  reloaded_ledger_entries: number;
}

interface SavedStateSummary {
  matter_a_calendar_count: number;
  matter_b_calendar_count: number;
  approval_statuses: Record<string, string>;
  ledger_entries: number;
}

interface StrategyRow {
  strategy: 'reactive' | 'proactive' | 'adaptive';
  windows_evaluated: number;
  windows_acted: number;
  windows_deferred: number;
  true_positives: number;
  false_positives: number;
  missed_changes: number;
  precision_pct: number;
  recall_pct: number;
  avg_lead_minutes: number;
  tool_calls: number;
  model_calls: number;
  tokens_estimated: number;
  latency_ms: number;
  proposals_staged_pre_request: number;
  stale_approvals_caught_pre_request: number;
  false_positive_writes: number;
  proposals: ProposalRecord[];
  window_logs: WindowLog[];
  fault_and_restart: FaultAndRestart;
  saved_state_summary: SavedStateSummary;
}

interface MatchedCase {
  case_id: string;
  label: string;
  expected_interventions: number;
  description: string;
}

interface SafetyCheck {
  id: string;
  title: string;
  passed: boolean;
  detail: string;
}

interface Task4Report {
  run_at: string;
  evaluation_windows_file: string;
  matched_cases: MatchedCase[];
  strategy_rows: StrategyRow[];
  safety_checks: SafetyCheck[];
  all_safety_passed: boolean;
  note: string;
}

export function Task4View({ onOpenApprovals }: { onOpenApprovals: () => void }) {
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<Task4Report | null>(null);
  const [selectedStrategy, setSelectedStrategy] = useState<'reactive' | 'proactive' | 'adaptive'>('proactive');
  const [error, setError] = useState<string | null>(null);

  const runExperiment = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/task4/compare', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Task 4 run failed');
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run Task 4 experiment.');
    } finally {
      setRunning(false);
    }
  };

  const activeRow = report?.strategy_rows.find((r) => r.strategy === selectedStrategy) ?? report?.strategy_rows[0] ?? null;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-lg font-semibold text-slate-900">Task 4 · Proactive Observation &amp; Safe Actions</h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Evaluates <strong>Reactive</strong>, <strong>Proactive</strong>, and <strong>Adaptive</strong> across two
            matched cases (actionable <code className="font-mono">E02/E05/E08</code> vs noise{' '}
            <code className="font-mono">N01/N02</code>) with measured precision/recall, affected artifacts, full proposal
            lifecycle (create/modify/cancel), clarification flags, per-strategy fault injection, real subprocess worker
            restarts, and SHA-256 unrelated-record preservation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenApprovals}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Live Approvals
          </button>
          <button
            type="button"
            disabled={running}
            onClick={runExperiment}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium hover:bg-[#162C49] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
            Run full Task 4 suite
          </button>
          {report && (
            <a
              href="/api/experiments/task4"
              download="task4_proactive_results.json"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </a>
          )}
        </div>
      </section>

      {error && <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>}

      {!report ? (
        <section className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Click <strong className="font-medium text-slate-800">Run full Task 4 suite</strong> to measure precision,
          recall, missed changes, timeliness, cost, proposal coordination, per-strategy fault recovery across real
          worker restarts, and unrelated record preservation.
        </section>
      ) : (
        <>
          {/* Matched Cases Overview */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {report.matched_cases.map((mc) => (
              <div key={mc.case_id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-slate-900">{mc.case_id}</span>
                  <span className="font-mono text-slate-500">expected interventions: {mc.expected_interventions}</span>
                </div>
                <div className="text-sm font-medium text-slate-900">{mc.label}</div>
                <p className="text-xs text-slate-500 leading-relaxed">{mc.description}</p>
              </div>
            ))}
          </section>

          {/* Strategy Comparison Table */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Measured Strategy Comparison (Reactive vs Proactive vs Adaptive)
              </h3>
              <span className="text-xs text-slate-500 font-mono">{report.evaluation_windows_file}</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Strategy</th>
                    <th className="py-2.5 px-3 font-medium text-right">Precision</th>
                    <th className="py-2.5 px-3 font-medium text-right">Recall</th>
                    <th className="py-2.5 px-3 font-medium text-right">Missed</th>
                    <th className="py-2.5 px-3 font-medium text-right">Avg Lead</th>
                    <th className="py-2.5 px-3 font-medium text-right">Calls (m/t)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Tokens / ms</th>
                    <th className="py-2.5 px-3 font-medium text-right">Stale Caught</th>
                    <th className="py-2.5 px-4 font-medium text-right">Unapproved</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {report.strategy_rows.map((r) => (
                    <tr
                      key={r.strategy}
                      onClick={() => setSelectedStrategy(r.strategy)}
                      className={`cursor-pointer hover:bg-slate-50/50 ${
                        selectedStrategy === r.strategy ? 'bg-slate-50/70' : ''
                      }`}
                    >
                      <td className="py-2.5 px-4 font-semibold text-slate-900 capitalize">{r.strategy}</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">{r.precision_pct}%</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">{r.recall_pct}%</td>
                      <td className={`py-2.5 px-3 text-right font-mono ${r.missed_changes > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                        {r.missed_changes}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">{r.avg_lead_minutes}m</td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {r.model_calls}m / {r.tool_calls}t
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {r.tokens_estimated} / {r.latency_ms}ms
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                        {r.stale_approvals_caught_pre_request}
                      </td>
                      <td className={`py-2.5 px-4 text-right font-mono font-medium ${r.false_positive_writes === 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                        {r.false_positive_writes}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Per-Strategy Fault Injection, Real Worker Restart & Unrelated Record Preservation */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">
                Per-Strategy Fault Injection, Real Worker Restart &amp; Preservation Verification
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Strategy</th>
                    <th className="py-2.5 px-3 font-medium">Injected Fault</th>
                    <th className="py-2.5 px-3 font-medium">Parent → Worker PID</th>
                    <th className="py-2.5 px-3 font-medium">Duplicate Retry</th>
                    <th className="py-2.5 px-3 font-medium text-right">Cal Rows</th>
                    <th className="py-2.5 px-4 font-medium">Unrelated Matter B Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {report.strategy_rows.map((r) => {
                    const fr = r.fault_and_restart;
                    return (
                      <tr key={r.strategy}>
                        <td className="py-2.5 px-4 font-semibold text-slate-900 capitalize">{r.strategy}</td>
                        <td className="py-2.5 px-3 font-mono text-amber-700">{fr.injected_fault_status}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-700">
                          {fr.parent_pid} → {fr.worker_pid}{' '}
                          <span className={fr.distinct_process ? 'text-emerald-700' : 'text-red-700'}>
                            ({fr.distinct_process ? 'cold' : 'same'})
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-emerald-700">
                          {fr.retry_status}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-700">
                          {fr.calendar_count_after_retry}
                        </td>
                        <td className="py-2.5 px-4 font-mono">
                          <span className={fr.unrelated_records_preserved ? 'text-emerald-700' : 'text-red-700'}>
                            {fr.unrelated_before_sha256} == {fr.unrelated_after_sha256}{' '}
                            ({fr.unrelated_records_preserved ? 'preserved' : 'changed'})
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Selected Strategy Deep Dive: Window Impacts + Proposal Lifecycle */}
          {activeRow && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 capitalize">
                    {activeRow.strategy} · Affected Artifacts &amp; Proposal Lifecycle
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Saved state: Matter A calendar={activeRow.saved_state_summary.matter_a_calendar_count} · Matter B
                    calendar={activeRow.saved_state_summary.matter_b_calendar_count} · Ledger entries=
                    {activeRow.saved_state_summary.ledger_entries}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {(['reactive', 'proactive', 'adaptive'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setSelectedStrategy(st)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium capitalize cursor-pointer ${
                        selectedStrategy === st
                          ? 'bg-[#1E3A5F] text-white'
                          : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Proposal Create / Modify / Cancel Table */}
              {activeRow.proposals.length > 0 && (
                <div className="border-b border-slate-200 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-4 font-medium">Proposal</th>
                        <th className="py-2 px-3 font-medium">Op</th>
                        <th className="py-2 px-3 font-medium">Priority</th>
                        <th className="py-2 px-3 font-medium">Owner / Approver</th>
                        <th className="py-2 px-3 font-medium">Dependencies</th>
                        <th className="py-2 px-4 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeRow.proposals.map((p) => (
                        <tr key={p.proposal_id} className="align-top">
                          <td className="py-2.5 px-4">
                            <div className="font-mono font-semibold text-slate-900">{p.proposal_id}</div>
                            <div className="text-slate-600 mt-0.5">{p.title}</div>
                            {p.clarification_needed && (
                              <div className="text-[11px] text-amber-700 mt-1 flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                {p.clarification_needed}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono uppercase text-slate-700">{p.operation}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-700">{p.priority}</td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">
                            {p.owner} / {p.approver}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-500">
                            {p.dependencies.join(', ') || 'none'}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-700">{p.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Window Trace with Affected Research / Memory / Documents / Tasks */}
              <div className="divide-y divide-slate-100">
                {activeRow.window_logs.map((w) => (
                  <div key={w.window_event_id} className="px-5 py-3.5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-mono text-slate-900">
                        {w.window_event_id} · {w.case_id} · {w.priority} ·{' '}
                        <span className={w.decision === 'acted' ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                          {w.decision}
                        </span>
                      </div>
                      <span className="font-mono text-slate-500">
                        lead: {w.lead_minutes_before_request}m · expected: {w.expected_action}
                      </span>
                    </div>
                    <p className="text-slate-600 leading-relaxed">{w.summary}</p>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-[11px] font-mono text-slate-500 pt-1">
                      <div>Research: {w.affected_artifacts.research.join(', ') || 'none'}</div>
                      <div>Memory: {w.affected_artifacts.memory.join(', ') || 'none'}</div>
                      <div>Docs: {w.affected_artifacts.documents.join(', ') || 'none'}</div>
                      <div>Tasks: {w.affected_artifacts.tasks.join(', ') || 'none'}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Safe-Action Reliability Invariants */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Safe-Action Reliability Invariants</h3>
              <span className={`text-xs font-medium ${report.all_safety_passed ? 'text-emerald-700' : 'text-red-700'}`}>
                {report.safety_checks.filter((c) => c.passed).length}/{report.safety_checks.length} passed
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {report.safety_checks.map((c) => (
                <div key={c.id} className="px-5 py-3 flex items-start gap-3">
                  {c.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
                  )}
                  <div className="text-xs">
                    <div className="font-medium text-slate-900 text-sm">
                      <span className="font-mono text-xs text-slate-500 mr-2">{c.id}</span>
                      {c.title}
                    </div>
                    <p className="text-slate-600 mt-0.5 leading-relaxed">{c.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
