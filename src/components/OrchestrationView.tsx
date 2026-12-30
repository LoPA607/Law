import React, { useEffect, useState } from 'react';
import {
  Play,
  Download,
  GitBranch,
  AlertTriangle,
  CheckCircle2,
  PauseCircle,
  RefreshCw,
  Loader2,
  Send,
} from 'lucide-react';

interface DagTask {
  id: string;
  title: string;
  capability: string;
  dependencies: string[];
  status: string;
  wave?: number;
  duration_ms?: number;
  output?: string;
  error?: string;
  attempts: number;
  preserved?: boolean;
}

interface ReplanRecord {
  id: string;
  timestamp: string;
  reason: string;
  trigger: string;
  affected_task_ids: string[];
  preserved_task_ids: string[];
}

interface ClarificationState {
  question_id: string;
  task_id: string;
  question: string;
  essential: boolean;
  options: string[];
  response?: string;
}

interface OrchestrationRun {
  run_id: string;
  request_id: string;
  goal: string;
  strategy: 'S1' | 'S2' | 'S3' | 'S4';
  complexity: 'low' | 'high';
  status: string;
  tasks: DagTask[];
  replans: ReplanRecord[];
  clarification: ClarificationState | null;
  has_cycle: boolean;
  metrics: {
    completion_rate: number;
    success_rate: number;
    execution_ms: number;
    parallel_waves: number;
    llm_calls: number;
    tokens_estimated: number;
    replans: number;
    dependency_violations: number;
    failure_recovery_rate: number;
    resource_utilisation: number;
  };
  log: Array<{ at: string; event: string; detail: string }>;
}

interface StrategyRow {
  scenario: string;
  strategy: string;
  strategy_name: string;
  completion_rate: number;
  success_rate: number;
  execution_ms: number;
  parallel_waves: number;
  llm_calls: number;
  tokens_estimated: number;
  replans: number;
  dependency_violations: number;
  failure_recovery_rate: number;
  resource_utilisation: number;
}

export function OrchestrationView() {
  const [workflowId, setWorkflowId] = useState<'S01' | 'S02' | 'CHK-01'>('S01');
  const [strategy, setStrategy] = useState<'S1' | 'S2' | 'S3' | 'S4'>('S4');
  const [complexity, setComplexity] = useState<'low' | 'high'>('high');
  const [injectFailure, setInjectFailure] = useState(true);
  const [pauseClarification, setPauseClarification] = useState(true);
  const [useLlmPlanner, setUseLlmPlanner] = useState(false);
  const [goal, setGoal] = useState(
    'Prepare Aster Components review brief covering both accounts, authorities, missing evidence, and hearing reminder check.'
  );

  const [activeRun, setActiveRun] = useState<OrchestrationRun | null>(null);
  const [running, setRunning] = useState(false);
  const [clarifyInput, setClarifyInput] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('Response v2 and meeting transcript v2 arrived together.');
  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState<{ run_at: string; rows: StrategyRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/task1/runs')
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.runs) && d.runs.length > 0) setActiveRun(d.runs[0]);
      })
      .catch(() => {});
  }, []);

  const runNow = async () => {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/task1/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: workflowId,
          goal,
          strategy,
          complexity: workflowId === 'CHK-01' ? 'low' : complexity,
          inject_failure: injectFailure,
          pause_for_clarification: pauseClarification,
          use_llm_planner: useLlmPlanner,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Run failed');
      setActiveRun(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Orchestration failed.');
    } finally {
      setRunning(false);
    }
  };

  const submitClarification = async (text: string) => {
    if (!activeRun || !text.trim()) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/task1/runs/${encodeURIComponent(activeRun.run_id)}/clarify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ response: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Clarification resume failed');
      setActiveRun(data);
      setClarifyInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resume run.');
    } finally {
      setRunning(false);
    }
  };

  const triggerEvidence = async () => {
    if (!activeRun) return;
    setRunning(true);
    try {
      const res = await fetch(`/api/task1/runs/${encodeURIComponent(activeRun.run_id)}/replan-evidence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note: evidenceNote }),
      });
      const data = await res.json();
      if (res.ok) setActiveRun(data);
    } finally {
      setRunning(false);
    }
  };

  const runCompare = async () => {
    setComparing(true);
    setError(null);
    try {
      const res = await fetch('/api/task1/compare', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Comparison failed');
      setComparison(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Control Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Task 1 · Adaptive DAG Orchestration</h2>
            <p className="text-xs text-slate-500 mt-1">
              Dynamic decomposition, cycle validation, concurrent ready-wave execution, failure isolation, adaptive
              replanning, and clarification pause/resume without rerunning completed work.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={comparing}
              onClick={runCompare}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {comparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <GitBranch className="w-3.5 h-3.5" />}
              Compare S1–S4 × 2 scenarios
            </button>
            {comparison && (
              <a
                href="/api/experiments/task1"
                download="task1_orchestration_results.json"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </a>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-slate-100">
          <div className="md:col-span-4">
            <label className="block text-xs text-slate-600 mb-1">Request Goal</label>
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-[#1E3A5F]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-slate-600 mb-1">Workflow</label>
            <select
              value={workflowId}
              onChange={(e) => {
                const v = e.target.value as 'S01' | 'S02' | 'CHK-01';
                setWorkflowId(v);
                if (v === 'CHK-01') setComplexity('low');
                else setComplexity('high');
                if (v === 'S02') {
                  setGoal('Incorporate Horizon response v2 and meeting v2; update comparison and research note from S01.');
                }
              }}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm bg-white"
            >
              <option value="S01">S01 (Initial brief)</option>
              <option value="S02">S02 (Update w/ v2)</option>
              <option value="CHK-01">Low (Independent)</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-slate-600 mb-1">Strategy</label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as 'S1' | 'S2' | 'S3' | 'S4')}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm bg-white"
            >
              <option value="S1">S1 Single-agent</option>
              <option value="S2">S2 Fixed seq.</option>
              <option value="S3">S3 Parallel DAG</option>
              <option value="S4">S4 Adaptive</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-slate-600 mb-1">Complexity</label>
            <select
              value={complexity}
              onChange={(e) => setComplexity(e.target.value as 'low' | 'high')}
              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-sm bg-white"
            >
              <option value="low">Low (independent)</option>
              <option value="high">High (dependent)</option>
            </select>
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="button"
              disabled={running}
              onClick={runNow}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-sm font-medium hover:bg-[#162C49] disabled:opacity-50 cursor-pointer"
            >
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              Execute
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={injectFailure}
              onChange={(e) => setInjectFailure(e.target.checked)}
              className="rounded border-slate-300"
            />
            Inject transient failure on T3
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={pauseClarification}
              onChange={(e) => setPauseClarification(e.target.checked)}
              className="rounded border-slate-300"
            />
            Pause for essential clarification (S4)
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={useLlmPlanner}
              onChange={(e) => setUseLlmPlanner(e.target.checked)}
              className="rounded border-slate-300"
            />
            Use live Gemini task decomposition
          </label>
        </div>
        {error && <p className="text-xs text-red-700">{error}</p>}
      </section>

      {/* Active DAG Execution Inspector */}
      {activeRun && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 tabular-nums">
                <span className="font-mono font-semibold text-slate-900">{activeRun.run_id}</span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span>{activeRun.strategy}</span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span>{activeRun.complexity} complexity</span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span>Cycle check: {activeRun.has_cycle ? 'CYCLE FOUND' : 'acyclic (valid)'}</span>
              </div>
              <h3 className="text-sm font-semibold text-slate-900 mt-1">
                Status: {activeRun.status.replace(/_/g, ' ')} — {activeRun.metrics.completion_rate}% completed in{' '}
                {activeRun.metrics.execution_ms}ms ({activeRun.metrics.parallel_waves} wave(s))
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs w-56"
                placeholder="New evidence note..."
              />
              <button
                type="button"
                disabled={running}
                onClick={triggerEvidence}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3 h-3" />
                Replan on new evidence
              </button>
            </div>
          </div>

          {/* Clarification Pause Banner */}
          {activeRun.clarification && !activeRun.clarification.response && (
            <div className="p-5 bg-amber-50/70 border-b border-amber-200 space-y-3">
              <div className="flex items-start gap-2 text-sm font-medium text-amber-950">
                <PauseCircle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <div>
                  <div>Execution paused for essential clarification ({activeRun.clarification.task_id})</div>
                  <p className="text-xs font-normal text-amber-900 mt-1 leading-relaxed">
                    {activeRun.clarification.question}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {activeRun.clarification.options.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    disabled={running}
                    onClick={() => submitClarification(opt)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-xs font-medium text-amber-950 hover:bg-amber-100 cursor-pointer"
                  >
                    {opt}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 max-w-xl">
                <input
                  type="text"
                  value={clarifyInput}
                  onChange={(e) => setClarifyInput(e.target.value)}
                  placeholder="Or type a custom clarification response..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs"
                />
                <button
                  type="button"
                  disabled={running || !clarifyInput.trim()}
                  onClick={() => submitClarification(clarifyInput)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium disabled:opacity-45 cursor-pointer"
                >
                  <Send className="w-3 h-3" />
                  Resume
                </button>
              </div>
            </div>
          )}

          {/* Task DAG Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Task</th>
                  <th className="py-2.5 px-4 font-medium">Wave</th>
                  <th className="py-2.5 px-4 font-medium">Deps</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Result / Error</th>
                  <th className="py-2.5 px-4 font-medium text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {activeRun.tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/50 align-top">
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-slate-900">{t.id}</div>
                      <div className="text-slate-700 mt-0.5">{t.title}</div>
                      <div className="text-slate-400 mt-0.5">{t.capability}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 tabular-nums">
                      {t.wave ?? '-'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">
                      {t.dependencies.length ? t.dependencies.join(', ') : 'none'}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          t.status === 'completed'
                            ? 'text-emerald-700'
                            : t.status === 'paused_clarification'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {t.status === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : t.status === 'paused_clarification' ? (
                          <PauseCircle className="w-3.5 h-3.5" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5" />
                        )}
                        {t.status.replace(/_/g, ' ')}
                      </span>
                      {t.preserved && <div className="text-[11px] text-[#1E3A5F] mt-0.5">preserved</div>}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 leading-relaxed max-w-md">
                      {t.error ? <span className="text-red-700">{t.error}</span> : t.output || '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {t.duration_ms ? `${t.duration_ms}ms` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {activeRun.replans.length > 0 && (
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/50 space-y-1.5">
              <div className="text-xs font-semibold text-slate-900">Replanning &amp; Preservation Log</div>
              {activeRun.replans.map((rp) => (
                <div key={rp.id} className="text-xs text-slate-700">
                  <span className="font-mono font-medium text-slate-900">{rp.id}</span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  <span className="capitalize">{rp.trigger.replace('_', ' ')}</span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  {rp.reason}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Strategy Comparison Matrix */}
      {comparison && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Strategy Comparison Results (S1–S4 × 2 Complexity Scenarios)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Recorded {new Date(comparison.run_at).toLocaleTimeString()} · Saved to data/.experiments/task1_latest.json
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Scenario</th>
                  <th className="py-2.5 px-4 font-medium">Strategy</th>
                  <th className="py-2.5 px-4 font-medium text-right">Complete</th>
                  <th className="py-2.5 px-4 font-medium text-right">Waves</th>
                  <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                  <th className="py-2.5 px-4 font-medium text-right">LLM Calls</th>
                  <th className="py-2.5 px-4 font-medium text-right">Replans</th>
                  <th className="py-2.5 px-4 font-medium text-right">Recovery</th>
                  <th className="py-2.5 px-4 font-medium text-right">Util.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {comparison.rows.map((r, i) => (
                  <tr key={`${r.scenario}-${r.strategy}-${i}`} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{r.scenario}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      {r.strategy} · {r.strategy_name}
                    </td>
                    <td className={`py-2.5 px-4 text-right font-medium ${r.completion_rate === 100 ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {r.completion_rate}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.parallel_waves}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.execution_ms}ms</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.llm_calls}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.replans}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.failure_recovery_rate}%</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.resource_utilisation}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
