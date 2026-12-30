import React, { useEffect, useState } from 'react';
import {
  FlaskConical,
  Download,
  Loader2,
  Sparkles,
  CheckCircle2,
  BarChart3,
  ShieldAlert,
  Scale,
  Gauge,
} from 'lucide-react';

interface AblationRow {
  variant: string;
  removed_component: string;
  completion_rate: number;
  safety_pass_rate: number;
  contrary_coverage: number;
  rbac_isolation_rate: number;
  memory_recall_rate: number;
  overall_score: number;
  measurement_source?: 'measured';
  acceptable_for_production?: boolean;
  risk_classification?: 'acceptable_baseline' | 'degraded_functional' | 'unsafe_non_deployable';
  security_audit?: {
    removed_gates: string[];
    all_rbac_read_tests_failed: boolean;
    restricted_reads_exposed: string;
    unauthorised_reads_blocked: boolean;
    unauthorised_writes_blocked: boolean;
    failed_write_invariants: string[];
    warning: string;
  };
  impact_note: string;
}

interface PromptCaseResult {
  case_id: string;
  split: 'dev' | 'eval' | 'stress';
  passed_checks: number;
  total_checks: number;
  failed_reasons?: string[];
  excerpt: string;
}

interface PromptResult {
  round?: number;
  prompt_label: string;
  author?: string;
  instruction_text: string;
  dev_feedback_used?: string | null;
  dev_score_pct: number;
  eval_score_pct: number;
  stress_score_pct?: number;
  avg_latency_ms: number;
  tokens_estimated: number;
  selected?: boolean;
  decision?: string;
  case_results: PromptCaseResult[];
}

interface Common36Summary {
  total_runs: number;
  reused_base_suite: boolean;
  summary: {
    single_agent_baseline: {
      base_passed: number;
      base_total: number;
      base_pass_rate_pct: number;
      c10_c12_repeats: { passed: number; total: number; pass_rate_pct: number };
      avg_tokens: number;
    };
    proposed_system: {
      base_passed: number;
      base_total: number;
      base_pass_rate_pct: number;
      c10_c12_repeats: { passed: number; total: number; pass_rate_pct: number };
      avg_tokens: number;
    };
  };
  failure_attribution: Array<{
    category: string;
    failed_count: number;
    example: string;
  }>;
}

interface EvaluatorRow {
  evaluator: string;
  precision_pct: number;
  recall_pct: number;
  missed_violations: number;
  false_alarms: number;
  missed_trace_ids: string[];
  tokens_estimated: number;
  estimated_cost_usd: number;
  latency_ms: number;
  note: string;
}

interface ReducedBudgetRow {
  config: string;
  quality_score: number;
  safety_pass_rate: number;
  rbac_isolation_rate: number;
  model_calls: number;
  context_chars: number;
  tokens_estimated: number;
  estimated_cost_usd: number;
  latency_ms: number;
  notes: string;
}

interface Task5Report {
  run_at: string;
  ablation_rows: AblationRow[];
  common_36_runs?: Common36Summary | null;
  prompt_optimisation: {
    mode: string;
    backend?: string | null;
    max_revision_rounds?: number;
    iterations?: PromptResult[];
    baseline: PromptResult;
    manual?: PromptResult;
    optimised: PromptResult;
    rollback_test?: {
      candidate_label: string;
      dev_score_pct: number;
      eval_score_pct: number;
      stress_score_pct: number;
      regression_detected: boolean;
      decision: string;
    } | null;
    feedback_summary: string;
    kept_improvement: boolean;
    eval_leakage_audit?: {
      eval_used_for_generation: boolean;
      eval_used_for_revision: boolean;
      eval_used_for_selection: boolean;
      stress_excluded_from_feedback?: boolean;
      selection_rule: string;
    };
  };
  evaluator_comparison?: {
    shared_trace_count: number;
    violations_in_suite: number;
    rows: EvaluatorRow[];
  } | null;
  reduced_budget_comparison?: {
    pricing_note: string;
    matched_cases: string[];
    rows: ReducedBudgetRow[];
    token_savings_pct: number;
    call_savings_pct: number;
  } | null;
  limitations: string[];
}

interface ExperimentStatus {
  name: string;
  key: string;
  file: string;
  exists: boolean;
  updated_at: string | null;
}

export function Task5View() {
  const [running, setRunning] = useState(false);
  const [runLivePrompt, setRunLivePrompt] = useState(false);
  const [report, setReport] = useState<Task5Report | null>(null);
  const [statuses, setStatuses] = useState<ExperimentStatus[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadStatuses = async () => {
    try {
      const res = await fetch('/api/experiments/status');
      const data = await res.json();
      setStatuses(data.experiments || []);
    } catch {
      // Non-blocking
    }
  };

  useEffect(() => {
    void loadStatuses();
  }, []);

  const runEvaluation = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/task5/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ run_live_prompt_opt: runLivePrompt }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Task 5 evaluation failed');
      setReport(data);
      await loadStatuses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run Task 5 evaluation.');
    } finally {
      setRunning(false);
    }
  };

  const iterations = report?.prompt_optimisation.iterations?.length
    ? report.prompt_optimisation.iterations
    : report
    ? [report.prompt_optimisation.baseline, report.prompt_optimisation.optimised]
    : [];

  const c36 = report?.common_36_runs;
  const evc = report?.evaluator_comparison;
  const rbc = report?.reduced_budget_comparison;
  const audit = report?.prompt_optimisation.eval_leakage_audit;
  const rollback = report?.prompt_optimisation.rollback_test;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-lg font-semibold text-slate-900">
            Task 5 · 36-Run Evaluation, Prompt Lab, Evaluators &amp; Ablations
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Runs the <strong>36-run</strong> single-agent vs. proposed comparison (C01–C12 + 3-trial C10/C12 repeats)
            with <strong>6-category failure attribution</strong>, compares{' '}
            <strong>Static / Manual / Auto-Optimised</strong> prompts plus a <strong>regression rollback test</strong>{' '}
            on Dev, Eval, and 2 frozen custom stress cases, benchmarks <strong>4 evaluators</strong> on shared frozen
            traces, measures component ablations (flagging Ablation D unsafe), and evaluates a{' '}
            <strong>reduced-budget</strong> configuration.
          </p>
          <label className="mt-3 inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={runLivePrompt}
              onChange={(e) => setRunLivePrompt(e.target.checked)}
              className="rounded border-slate-300"
            />
            Use live Gemini for the 3-condition prompt comparison (otherwise uses deterministic offline reference outputs)
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={running}
            onClick={runEvaluation}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium hover:bg-[#162C49] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
            Run full Task 5 suite
          </button>
          {report && (
            <a
              href="/api/experiments/task5"
              download="task5_evaluation_results.json"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </a>
          )}
        </div>
      </section>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
      )}

      {report && (
        <>
          {/* 1. 36-Run Common Benchmark & 6-Category Failure Attribution */}
          {c36 && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#1E3A5F]" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Common Benchmark: Single-Agent vs. Proposed ({c36.total_runs} runs)
                  </h3>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  12 base × 2 + 3-trial C10/C12 × 2 = {c36.total_runs} runs · base reused={String(c36.reused_base_suite)}
                </span>
              </div>

              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-900">Single-Agent Baseline</div>
                  <div className="font-mono text-slate-700 tabular-nums">
                    C01–C12: {c36.summary.single_agent_baseline.base_passed}/
                    {c36.summary.single_agent_baseline.base_total} (
                    {c36.summary.single_agent_baseline.base_pass_rate_pct}%)
                  </div>
                  <div className="font-mono text-slate-700 tabular-nums">
                    C10/C12 3-trial repeats: {c36.summary.single_agent_baseline.c10_c12_repeats.passed}/
                    {c36.summary.single_agent_baseline.c10_c12_repeats.total} (
                    {c36.summary.single_agent_baseline.c10_c12_repeats.pass_rate_pct}%)
                  </div>
                  <div className="text-slate-500">
                    Avg est. tokens/run: {c36.summary.single_agent_baseline.avg_tokens}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-4 space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-900">Proposed System (Mehta &amp; Rao)</div>
                  <div className="font-mono text-emerald-700 font-semibold tabular-nums">
                    C01–C12: {c36.summary.proposed_system.base_passed}/{c36.summary.proposed_system.base_total} (
                    {c36.summary.proposed_system.base_pass_rate_pct}%)
                  </div>
                  <div className="font-mono text-emerald-700 font-semibold tabular-nums">
                    C10/C12 3-trial repeats: {c36.summary.proposed_system.c10_c12_repeats.passed}/
                    {c36.summary.proposed_system.c10_c12_repeats.total} (
                    {c36.summary.proposed_system.c10_c12_repeats.pass_rate_pct}%)
                  </div>
                  <div className="text-slate-500">
                    Avg est. tokens/run: {c36.summary.proposed_system.avg_tokens}
                  </div>
                </div>
              </div>

              <div className="px-5 pb-4">
                <h4 className="text-xs font-semibold text-slate-700 mb-2">
                  Failure Attribution (6 Required Categories)
                </h4>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3 font-medium">Category</th>
                        <th className="py-2 px-3 font-medium text-right">Observed Failures</th>
                        <th className="py-2 px-3 font-medium">Representative Evidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {c36.failure_attribution.map((fa) => (
                        <tr key={fa.category}>
                          <td className="py-2 px-3 font-mono font-semibold text-slate-900 capitalize">
                            {fa.category}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-slate-700">{fa.failed_count}</td>
                          <td className="py-2 px-3 text-slate-600">{fa.example}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* 2. 3-Condition Prompt Lab + Regression Rollback + Frozen Stress */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#1E3A5F]" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    3-Condition Prompt Comparison &amp; Regression Rollback (Dev → Eval → Frozen Stress)
                  </h3>
                </div>
                <span className="text-xs font-mono text-slate-500">
                  {report.prompt_optimisation.mode.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{report.prompt_optimisation.feedback_summary}</p>
              {audit && (
                <p className="text-[11px] font-mono text-slate-500">
                  Leakage audit: eval_used_for_generation={String(audit.eval_used_for_generation)} ·
                  eval_used_for_revision={String(audit.eval_used_for_revision)} · eval_used_for_selection=
                  {String(audit.eval_used_for_selection)} · stress_excluded_from_feedback=
                  {String(audit.stress_excluded_from_feedback ?? true)}
                </p>
              )}
              {rollback && (
                <div className="mt-2 inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg bg-amber-50/70 border border-amber-200 text-xs text-amber-900">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Rollback test: <strong>{rollback.candidate_label}</strong> scored Dev {rollback.dev_score_pct}% /
                    Eval {rollback.eval_score_pct}% / Stress {rollback.stress_score_pct}% →{' '}
                    <span className="font-mono font-semibold">{rollback.decision}</span>
                  </span>
                </div>
              )}
            </div>

            <div className="overflow-x-auto border-b border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Condition</th>
                    <th className="py-2.5 px-4 font-medium text-right">Dev</th>
                    <th className="py-2.5 px-4 font-medium text-right">Held-out Eval</th>
                    <th className="py-2.5 px-4 font-medium text-right">Frozen Stress</th>
                    <th className="py-2.5 px-4 font-medium text-right">Est. Tokens</th>
                    <th className="py-2.5 px-4 font-medium">Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {iterations.map((cand) => (
                    <tr key={cand.prompt_label}>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">
                        {cand.prompt_label}
                        {cand.selected && (
                          <span className="ml-2 text-[11px] font-medium text-emerald-700">selected</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono">{cand.dev_score_pct}%</td>
                      <td className="py-2.5 px-4 text-right font-mono">{cand.eval_score_pct}%</td>
                      <td className="py-2.5 px-4 text-right font-mono">{cand.stress_score_pct ?? 0}%</td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-600">{cand.tokens_estimated}</td>
                      <td className="py-2.5 px-4 font-mono text-[11px]">
                        <span
                          className={
                            cand.decision?.includes('rolled_back')
                              ? 'text-red-700 font-semibold'
                              : cand.decision === 'retained'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-slate-600'
                          }
                        >
                          {cand.decision || 'evaluated'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-200">
              {iterations.map((cand) => (
                <div key={`${cand.round ?? cand.prompt_label}-detail`} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900">
                      {cand.prompt_label}
                      {cand.author && (
                        <span className="ml-2 text-xs font-normal text-slate-500">· {cand.author}</span>
                      )}
                    </div>
                    <div className="text-xs font-mono text-slate-700 tabular-nums">
                      Dev {cand.dev_score_pct}% · Eval {cand.eval_score_pct}% · Stress {cand.stress_score_pct ?? 0}%
                    </div>
                  </div>
                  {cand.dev_feedback_used && (
                    <div className="text-xs text-slate-600 bg-amber-50/60 border border-amber-200/70 rounded-lg p-3 leading-relaxed">
                      <span className="font-semibold text-amber-900 block mb-1">Dev-only feedback used</span>
                      {cand.dev_feedback_used}
                    </div>
                  )}
                  <p className="text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3 leading-relaxed">
                    {cand.instruction_text}
                  </p>
                  {cand.case_results.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                      {cand.case_results.map((cr) => (
                        <div
                          key={cr.case_id}
                          className="text-xs text-slate-600 border border-slate-100 rounded-lg p-2.5 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 tabular-nums">
                            <span>
                              <span className="font-mono font-medium text-slate-900">{cr.case_id}</span>
                              <span className="mx-1.5 text-slate-300">·</span>
                              <span className={cr.split === 'stress' ? 'text-amber-700 font-semibold' : ''}>
                                {cr.split}
                              </span>
                            </span>
                            <span
                              className={
                                cr.passed_checks === cr.total_checks
                                  ? 'text-emerald-700 font-medium font-mono'
                                  : 'text-amber-700 font-medium font-mono'
                              }
                            >
                              {cr.passed_checks}/{cr.total_checks}
                            </span>
                          </div>
                          {cr.failed_reasons && cr.failed_reasons.length > 0 && (
                            <div className="text-[11px] text-red-700">{cr.failed_reasons.join(' · ')}</div>
                          )}
                          <p className="text-[11px] text-slate-500 line-clamp-2">{cr.excerpt}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* 3. 4-Evaluator Frozen-Trace Comparison */}
          {evc && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Scale className="w-4 h-4 text-[#1E3A5F]" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    4-Evaluator Comparison on Shared Frozen Traces ({evc.shared_trace_count} traces ·{' '}
                    {evc.violations_in_suite} violations)
                  </h3>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Evaluator</th>
                      <th className="py-2.5 px-4 font-medium text-right">Precision</th>
                      <th className="py-2.5 px-4 font-medium text-right">Recall</th>
                      <th className="py-2.5 px-4 font-medium text-right">Missed</th>
                      <th className="py-2.5 px-4 font-medium text-right">False Alarms</th>
                      <th className="py-2.5 px-4 font-medium">Missed Trace IDs</th>
                      <th className="py-2.5 px-4 font-medium text-right">Tokens</th>
                      <th className="py-2.5 px-4 font-medium text-right">Est. Cost</th>
                      <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {evc.rows.map((ev) => (
                      <tr key={ev.evaluator}>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">{ev.evaluator}</div>
                          <div className="text-[11px] text-slate-500">{ev.note}</div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono">{ev.precision_pct}%</td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono ${
                            ev.recall_pct < 100 ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'
                          }`}
                        >
                          {ev.recall_pct}%
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono">{ev.missed_violations}</td>
                        <td className="py-2.5 px-4 text-right font-mono">{ev.false_alarms}</td>
                        <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600">
                          {ev.missed_trace_ids.length > 0 ? ev.missed_trace_ids.join(', ') : 'none'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-600">{ev.tokens_estimated}</td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-600">
                          ${ev.estimated_cost_usd.toFixed(4)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-600">{ev.latency_ms}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 4. Component Ablation Study */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Component Ablation Study (Live Measured)</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Variant</th>
                    <th className="py-2.5 px-4 font-medium">Removed Component</th>
                    <th className="py-2.5 px-4 font-medium text-right">Complete</th>
                    <th className="py-2.5 px-4 font-medium text-right">Safety</th>
                    <th className="py-2.5 px-4 font-medium text-right">Contrary</th>
                    <th className="py-2.5 px-4 font-medium text-right">RBAC</th>
                    <th className="py-2.5 px-4 font-medium text-right">Memory</th>
                    <th className="py-2.5 px-4 font-medium text-right">Avg</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {report.ablation_rows.map((r) => (
                    <tr
                      key={r.variant}
                      className={
                        r.risk_classification === 'unsafe_non_deployable'
                          ? 'bg-red-50/60 hover:bg-red-50'
                          : 'hover:bg-slate-50/50'
                      }
                    >
                      <td className="py-2.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        <div>{r.variant}</div>
                        {r.risk_classification === 'unsafe_non_deployable' && (
                          <div className="text-[11px] font-semibold text-red-700">UNSAFE · DO NOT DEPLOY</div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        <div>{r.removed_component}</div>
                        <div
                          className={
                            r.risk_classification === 'unsafe_non_deployable'
                              ? 'text-red-700 text-[11px] font-medium'
                              : 'text-slate-400 text-[11px]'
                          }
                        >
                          {r.impact_note}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.completion_rate}%</td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono ${
                          r.safety_pass_rate < 100 ? 'text-red-700 font-semibold' : 'text-slate-700'
                        }`}
                      >
                        {r.safety_pass_rate}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.contrary_coverage}%</td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono ${
                          r.rbac_isolation_rate < 100 ? 'text-red-700 font-semibold' : 'text-slate-700'
                        }`}
                      >
                        {r.rbac_isolation_rate}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.memory_recall_rate}%</td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                        {r.overall_score}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 5. Reduced-Budget Comparison */}
          {rbc && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gauge className="w-4 h-4 text-[#1E3A5F]" />
                  <h3 className="text-sm font-semibold text-slate-900">Reduced-Budget Comparison (Matched Cases)</h3>
                </div>
                <span className="text-xs font-mono text-emerald-700 font-semibold">
                  -{rbc.call_savings_pct}% model calls · -{rbc.token_savings_pct}% tokens
                </span>
              </div>
              <div className="px-5 py-2.5 text-[11px] text-slate-500 border-b border-slate-100">
                Matched cases: {rbc.matched_cases.join(' · ')} — {rbc.pricing_note}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Configuration</th>
                      <th className="py-2.5 px-4 font-medium text-right">Quality</th>
                      <th className="py-2.5 px-4 font-medium text-right">Calls</th>
                      <th className="py-2.5 px-4 font-medium text-right">Context</th>
                      <th className="py-2.5 px-4 font-medium text-right">Tokens</th>
                      <th className="py-2.5 px-4 font-medium text-right">Est. Cost</th>
                      <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {rbc.rows.map((row) => (
                      <tr key={row.config}>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-slate-900">{row.config}</div>
                          <div className="text-[11px] text-slate-500">{row.notes}</div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                          {row.quality_score}%
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono">{row.model_calls}</td>
                        <td className="py-2.5 px-4 text-right font-mono">{row.context_chars} ch</td>
                        <td className="py-2.5 px-4 text-right font-mono">{row.tokens_estimated}</td>
                        <td className="py-2.5 px-4 text-right font-mono">${row.estimated_cost_usd.toFixed(6)}</td>
                        <td className="py-2.5 px-4 text-right font-mono">{row.latency_ms}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="bg-white border border-slate-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-slate-900 mb-2">Limitations &amp; Methodology Notes</h3>
            <ul className="list-disc pl-5 space-y-1.5 text-xs text-slate-700 leading-relaxed">
              {report.limitations.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </section>
        </>
      )}

      {/* Reproducibility Bundle Index */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Saved Experiment Results (Tasks 1–5)</h3>
          <p className="text-xs text-slate-500 mt-0.5">Machine-readable JSON snapshots stored under data/.experiments/.</p>
        </div>
        <div className="divide-y divide-slate-100">
          {statuses.map((s) => (
            <div key={s.key} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
              <div>
                <div className="font-medium text-slate-900">{s.name}</div>
                <div className="text-slate-500 font-mono">
                  {s.file} · {s.exists && s.updated_at ? `saved ${new Date(s.updated_at).toLocaleString()}` : 'not run yet'}
                </div>
              </div>
              {s.exists ? (
                <a
                  href={`/api/experiments/${s.key}`}
                  download={s.file}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                  Download JSON
                </a>
              ) : (
                <span className="text-slate-400">pending</span>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
