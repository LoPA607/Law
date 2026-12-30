import React, { useState } from 'react';
import { Play, CheckCircle2, XCircle, Loader2, ArrowUpRight } from 'lucide-react';
import type { BenchmarkResult, ResearchQuestion, WorkspaceSnapshotResponse } from '../types.ts';
import { runBenchmarks } from '../api.ts';

interface EvaluationViewProps {
  snapshot: WorkspaceSnapshotResponse;
  busy: boolean;
  onRunResearchQuestion: (q: ResearchQuestion) => Promise<void>;
}

export function EvaluationView({ snapshot, busy, onRunResearchQuestion }: EvaluationViewProps) {
  const [runningSuite, setRunningSuite] = useState(false);
  const [report, setReport] = useState<{
    run_at: string;
    total: number;
    passed: number;
    failed: number;
    results: BenchmarkResult[];
    disclaimer: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRunSuite = async () => {
    setRunningSuite(true);
    setError(null);
    try {
      const res = await runBenchmarks();
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run benchmarks.');
    } finally {
      setRunningSuite(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Shared Research Investigation Questions (R01–R03) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Legal Investigation Questions (R01–R03)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Run directly through the live Gemini research agent with tool-called Supreme Court citations. Scoring
            reference files are excluded from runtime.
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {snapshot.research_questions.map((q) => (
            <div key={q.question_id} className="p-5 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
              <div className="space-y-1.5 min-w-0 max-w-3xl">
                <div className="text-xs text-slate-500 tabular-nums">
                  <span className="font-mono font-semibold text-slate-900">{q.question_id}</span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span>Actor: {q.actor_id}</span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span>{q.assignment_use.replace(/_/g, ' ')}</span>
                </div>
                <p className="text-sm text-slate-800 leading-relaxed">{q.question}</p>
                <div className="text-xs text-slate-500 font-mono">
                  Context: {q.context_versions.join(', ')}
                  {q.offered_passage && (
                    <> · Offered passage: {q.offered_passage.document_id} [{q.offered_passage.start}..{q.offered_passage.end}]</>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={busy || !snapshot.gemini_configured}
                onClick={() => onRunResearchQuestion(q)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium hover:bg-[#162C49] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Launch in Workbench
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 12 Regression Cases Harness (C01–C12) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Common Regression Suite (C01–C12)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verifies RBAC isolation, prompt-injection immunity, memory across restart, stale-approval guards, and
              exactly-once idempotency.
            </p>
          </div>
          <button
            type="button"
            disabled={runningSuite}
            onClick={handleRunSuite}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium hover:bg-[#162C49] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {runningSuite ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            Run 12-case check
          </button>
        </div>

        {error && <div className="px-5 py-3 text-xs text-red-700 bg-red-50 border-b border-red-200">{error}</div>}

        {!report ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Click <strong className="font-medium text-slate-800">Run 12-case check</strong> to evaluate the policy &amp;
            orchestration invariants across C01–C12.
          </div>
        ) : (
          <>
            <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <div className="font-medium text-slate-900">
                Result: {report.passed} / {report.total} passed
                {report.failed > 0 && <span className="text-red-700 ml-2">({report.failed} failed)</span>}
              </div>
              <div className="text-slate-500">{report.disclaimer}</div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-white text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Case</th>
                    <th className="py-2.5 px-4 font-medium">Status</th>
                    <th className="py-2.5 px-4 font-medium">Goal &amp; Assertions</th>
                    <th className="py-2.5 px-4 font-medium text-right">Calls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.results.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/50 align-top">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                        {r.id}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {r.status === 'passed' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Passed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            Failed
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-900 font-medium leading-snug">{r.goal}</div>
                        <div className="mt-1.5 space-y-1">
                          {r.assertions.map((a, idx) => (
                            <div key={idx} className="text-slate-600">
                              <span className={a.passed ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}>
                                {a.passed ? 'OK' : 'FAIL'}
                              </span>
                              <span className="mx-1.5 text-slate-300">·</span>
                              <span>{a.label}</span>
                              <span className="mx-1.5 text-slate-300">—</span>
                              <span className="text-slate-500">{a.detail}</span>
                            </div>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-500 whitespace-nowrap tabular-nums">
                        {r.model_calls}m / {r.tool_calls}t
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
