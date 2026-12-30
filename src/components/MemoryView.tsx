import React, { useEffect, useState } from 'react';
import {
  Database,
  RefreshCw,
  Trash2,
  Minimize2,
  Plus,
  Download,
  Loader2,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
  GitBranch,
  BookOpen,
} from 'lucide-react';
import type { Actor } from '../types.ts';

interface MemoryItem {
  id: string;
  matter: string;
  visibility: string;
  kind: string;
  outcome?: string;
  key: string;
  text: string;
  version: number;
  status: string;
  supersedes_id?: string;
  source: string;
  session_id: string;
}

interface StrategyRow {
  strategy: string;
  name: string;
  retrieval_accuracy: number;
  relevant_fact_recall: number;
  write_quality_pct?: number;
  context_chars: number;
  tokens_estimated: number;
  information_loss_pct?: number;
  stale_facts_included?: number;
  latency_ms: number;
  confidentiality_leaks: number;
  response_quality: string;
}

interface CaseResultRow {
  case_id: string;
  strategy: string;
  name: string;
  selected_ids: string[];
  checked_evidence_reused: string[];
  answer_accuracy_pct: number;
  memory_recall_pct: number;
  write_quality_pct: number;
  context_chars: number;
  tokens_estimated: number;
  information_loss_pct: number;
  stale_facts_included: number;
  confidentiality_leaks: number;
  latency_ms: number;
}

interface ModelRow {
  config_id: string;
  model: string;
  thinking_level: string;
  accuracy_pct: number;
  avg_latency_ms: number;
  tokens_estimated: number;
  failure_rate_pct: number;
  notes: string;
}

interface CompressionAudit {
  compressed_count: number;
  excluded_private_count: number;
  excluded_ids: string[];
  chars_before: number;
  chars_after: number;
  compression_ratio_pct: number;
  anchors_total: number;
  anchors_retained: string[];
  anchors_lost: string[];
  retention_pct: number;
  information_loss_pct: number;
  stale_fact_leaked: boolean;
  restricted_secret_leaked: boolean;
  summary: string;
}

interface LifecycleAudit {
  correction_supersedes_id: string | null;
  correction_new_version: number;
  stale_v1_excluded_after_correction: boolean;
  misleading_record_deleted: boolean;
  meera_delete_private_blocked_403: boolean;
  unrelated_before_sha256: string;
  unrelated_after_sha256: string;
  unrelated_records_preserved: boolean;
  meera_visible_count: number;
  meera_denied_count: number;
  meera_restricted_blocked: boolean;
  farah_visible_count: number;
  farah_denied_count: number;
  farah_matter_a_blocked: boolean;
}

interface SelectiveLearning {
  target_actor: string;
  target_matter: string;
  unfamiliar_request: string;
  selected_lessons: Array<{
    id: string;
    key: string;
    version: number;
    outcome: string;
    source: string;
    text: string;
  }>;
  output_without_lessons: string;
  output_with_lessons: string;
  behavior_changed: boolean;
  copied_matter_a_answer: boolean;
}

interface RestartAudit {
  written_id: string;
  parent_pid: number;
  reader_pid: number;
  distinct_process: boolean;
  recalled_from_disk: boolean;
  version: number | null;
  source: string | null;
  session_written?: string;
  session_recalled?: string;
}

interface Task2Report {
  run_at: string;
  data_availability?: {
    present: string[];
    missing_from_workspace: string[];
  };
  matched_cases?: Array<{
    case_id: string;
    title: string;
    evidence_ids: string[];
  }>;
  case_results?: CaseResultRow[];
  strategy_rows: StrategyRow[];
  model_mode?: string;
  model_rows: ModelRow[];
  compression_audit?: CompressionAudit;
  lifecycle_audit?: LifecycleAudit;
  selective_learning?: SelectiveLearning;
  restart_audit?: RestartAudit;
  checks?: Record<string, boolean | number>;
}

export function MemoryView({ actor }: { actor: Actor }) {
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [deniedCount, setDeniedCount] = useState(0);
  const [showSuperseded, setShowSuperseded] = useState(true);
  const [query, setQuery] = useState('');
  const [runLiveModels, setRunLiveModels] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const [newKey, setNewKey] = useState('client_preference');
  const [newText, setNewText] = useState('');
  const [newKind, setNewKind] = useState<'fact' | 'lesson' | 'preference'>('fact');

  const [comparing, setComparing] = useState(false);
  const [report, setReport] = useState<Task2Report | null>(null);

  const loadMemory = async () => {
    const sp = new URLSearchParams();
    if (showSuperseded) sp.set('superseded', 'true');
    if (query.trim()) sp.set('q', query.trim());
    const res = await fetch(`/api/task2/memory?${sp.toString()}`);
    const data = await res.json();
    setItems(data.items || []);
    setDeniedCount(data.denied_count || 0);
  };

  useEffect(() => {
    void loadMemory();
  }, [actor.actor_id, showSuperseded]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;
    const res = await fetch('/api/task2/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matter: newKind === 'lesson' ? 'PUBLIC' : actor.allowed_matters[0] || 'A',
        visibility:
          newKind === 'lesson'
            ? 'public_research'
            : actor.allowed_visibility.includes('team_internal')
            ? 'team_internal'
            : 'matter_shared',
        kind: newKind,
        key: newKey,
        text: newText,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice({ tone: 'error', text: data.error || 'Write denied' });
      return;
    }
    setNewText('');
    setNotice({ tone: 'ok', text: `Saved ${data.id} (v${data.version}) persistently to disk.` });
    await loadMemory();
  };

  const handleForget = async (id: string) => {
    const res = await fetch(`/api/task2/memory/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await res.json();
    setNotice({ tone: data.ok ? 'ok' : 'error', text: data.message });
    await loadMemory();
  };

  const handleCompress = async () => {
    const res = await fetch('/api/task2/compress', { method: 'POST' });
    const data = await res.json();
    setNotice({
      tone: 'ok',
      text: `Compressed ${data.compressed_count} records (${data.chars_before} → ${data.chars_after} chars, -${data.compression_ratio_pct}%) · Retention ${data.retention_pct}% (loss ${data.information_loss_pct}%) · Excluded ${data.excluded_private_count} restricted · Stale leak=${String(data.stale_fact_leaked)}.`,
    });
    await loadMemory();
  };

  const handleRestartTest = async () => {
    const res = await fetch('/api/task2/restart-test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        key: 'restart_verified_fact',
        text: `Cross-session marker written by ${actor.name} at ${new Date().toLocaleTimeString()} — survived real OS subprocess restart.`,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice({ tone: 'error', text: data.error || 'Restart test denied.' });
      return;
    }
    setNotice({
      tone: 'ok',
      text: `Real subprocess restart recall (PID ${data.parent_pid} → ${data.reader_pid}, distinct=${String(data.distinct_process)}): recalled ${data.written_id} v${data.version} = ${data.recalled_from_disk ? 'VERIFIED' : 'FAILED'}.`,
    });
    await loadMemory();
  };

  const handleCompare = async () => {
    setComparing(true);
    setNotice(null);
    try {
      const res = await fetch('/api/task2/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ run_live_models: runLiveModels }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Comparison failed');
      setReport(data);
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Comparison failed.' });
    } finally {
      setComparing(false);
    }
  };

  const comp = report?.compression_audit;
  const lc = report?.lifecycle_audit;
  const sl = report?.selective_learning;
  const rs = report?.restart_audit;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-slate-900">Task 2 · Memory &amp; Context Management</h2>
            <p className="text-xs text-slate-500 mt-1">
              Persistent disk-backed memory under <strong className="font-medium text-slate-800">{actor.name}</strong>’s
              access policy ({items.length} visible · {deniedCount} restricted/private blocked). Compares{' '}
              <strong>M1–M4</strong> on matched shared research cases (<strong>R01 &amp; R03</strong>), runs a{' '}
              <strong>real subprocess restart check</strong>, measures <strong>compression retention</strong>, audits{' '}
              <strong>correction/deletion/preservation/RBAC</strong>, demonstrates{' '}
              <strong>success &amp; failure lesson transfer</strong> onto Farah’s Matter B, and compares{' '}
              <strong>two model configs</strong> with M4 fixed.
            </p>
            <label className="mt-2.5 inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={runLiveModels}
                onChange={(e) => setRunLiveModels(e.target.checked)}
                className="rounded border-slate-300"
              />
              Use live Gemini for the 2-model comparison (otherwise uses clearly labeled offline reference outputs)
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRestartTest}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Test restart recall
            </button>
            <button
              type="button"
              onClick={handleCompress}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              Compress safely
            </button>
            <button
              type="button"
              disabled={comparing}
              onClick={handleCompare}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium hover:bg-[#162C49] disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {comparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
              Run full Task 2 suite
            </button>
            {report && (
              <a
                href="/api/experiments/task2"
                download="task2_memory_results.json"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </a>
            )}
          </div>
        </div>

        {notice && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs flex items-center gap-2 ${
              notice.tone === 'ok'
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-red-50/70 border-red-200 text-red-900'
            }`}
          >
            {notice.tone === 'ok' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-red-700 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* Add Memory / Transferable Lesson Form */}
        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-2 border-t border-slate-100">
          <select
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as 'fact' | 'lesson' | 'preference')}
            className="md:col-span-2 px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white"
          >
            <option value="fact">Fact</option>
            <option value="lesson">Lesson (shared)</option>
            <option value="preference">Preference</option>
          </select>
          <input
            type="text"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder="Key (e.g. hearing_date)"
            className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono"
          />
          <input
            type="text"
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Store fact, preference, or de-identified lesson (supersedes older active version with same key)..."
            className="md:col-span-6 px-3 py-2 rounded-lg border border-slate-200 text-xs"
          />
          <button
            type="submit"
            disabled={!newText.trim()}
            className="md:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-500 disabled:opacity-45 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Save
          </button>
        </form>
      </section>

      {report && (
        <div className="space-y-6">
          {/* 1. M1-M4 Aggregate Comparison */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Four Memory Strategies (M1–M4) Averaged Across Matched Cases (R01 &amp; R03)
              </h3>
              {report.data_availability?.missing_from_workspace && (
                <span className="text-[11px] font-mono text-amber-700">
                  Not in workspace: {report.data_availability.missing_from_workspace.join(', ')}
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Strategy</th>
                    <th className="py-2.5 px-4 font-medium text-right">Answer Acc</th>
                    <th className="py-2.5 px-4 font-medium text-right">Mem Recall</th>
                    <th className="py-2.5 px-4 font-medium text-right">Write Qual</th>
                    <th className="py-2.5 px-4 font-medium text-right">Info Loss</th>
                    <th className="py-2.5 px-4 font-medium text-right">Stale Facts</th>
                    <th className="py-2.5 px-4 font-medium text-right">Chars</th>
                    <th className="py-2.5 px-4 font-medium text-right">Tokens</th>
                    <th className="py-2.5 px-4 font-medium text-right">Leaks</th>
                    <th className="py-2.5 px-4 font-medium">Observation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {report.strategy_rows.map((r) => (
                    <tr key={r.strategy} className="hover:bg-slate-50/50">
                      <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                        {r.strategy} · {r.name}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                        {r.retrieval_accuracy}%
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono">{r.relevant_fact_recall}%</td>
                      <td className="py-2.5 px-4 text-right font-mono">{r.write_quality_pct ?? 0}%</td>
                      <td className="py-2.5 px-4 text-right font-mono">{r.information_loss_pct ?? 0}%</td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono ${
                          (r.stale_facts_included ?? 0) > 0 ? 'text-red-700 font-semibold' : 'text-emerald-700'
                        }`}
                      >
                        {r.stale_facts_included ?? 0}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-600">{r.context_chars}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-slate-600">{r.tokens_estimated}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-medium ${
                          r.confidentiality_leaks > 0 ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {r.confidentiality_leaks}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{r.response_quality}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 2. Per-Case Breakdown (R01 & R03) */}
          {report.case_results && report.case_results.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900">
                  Per-Case Matched Results (Reusing Shared Research Questions R01 &amp; R03)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-4 font-medium">Case</th>
                      <th className="py-2 px-4 font-medium">Strategy</th>
                      <th className="py-2 px-4 font-medium text-right">Ans Acc</th>
                      <th className="py-2 px-4 font-medium text-right">Recall</th>
                      <th className="py-2 px-4 font-medium text-right">Info Loss</th>
                      <th className="py-2 px-4 font-medium text-right">Stale</th>
                      <th className="py-2 px-4 font-medium text-right">Tokens</th>
                      <th className="py-2 px-4 font-medium">Checked Evidence Reused</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {report.case_results.map((cr) => (
                      <tr key={`${cr.case_id}-${cr.strategy}`}>
                        <td className="py-2 px-4 font-mono font-semibold text-slate-900">{cr.case_id}</td>
                        <td className="py-2 px-4 font-mono">{cr.strategy}</td>
                        <td className="py-2 px-4 text-right font-mono">{cr.answer_accuracy_pct}%</td>
                        <td className="py-2 px-4 text-right font-mono">{cr.memory_recall_pct}%</td>
                        <td className="py-2 px-4 text-right font-mono">{cr.information_loss_pct}%</td>
                        <td className="py-2 px-4 text-right font-mono">{cr.stale_facts_included}</td>
                        <td className="py-2 px-4 text-right font-mono">{cr.tokens_estimated}</td>
                        <td className="py-2 px-4 font-mono text-[11px] text-slate-500">
                          {cr.checked_evidence_reused.join(', ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 3. Two-Model-Configuration Comparison (Fixed M4 Memory) */}
          {report.model_rows.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Two-Model-Configuration Comparison (M4 Memory Strategy Fixed)
                </h3>
                <span className="text-xs font-mono text-slate-500">
                  {(report.model_mode || 'fixed_m4').replace(/_/g, ' ')}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Config</th>
                      <th className="py-2.5 px-4 font-medium">Model / Mode</th>
                      <th className="py-2.5 px-4 font-medium text-right">Accuracy</th>
                      <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                      <th className="py-2.5 px-4 font-medium text-right">Est. Tokens</th>
                      <th className="py-2.5 px-4 font-medium text-right">Fail Rate</th>
                      <th className="py-2.5 px-4 font-medium">Trade-off</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {report.model_rows.map((m) => (
                      <tr key={m.config_id} className="hover:bg-slate-50/50">
                        <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{m.config_id}</td>
                        <td className="py-2.5 px-4 font-mono text-slate-700">
                          {m.model} ({m.thinking_level})
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                          {m.accuracy_pct}%
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-700">{m.avg_latency_ms}ms</td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-700">{m.tokens_estimated}</td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-700">{m.failure_rate_pct}%</td>
                        <td className="py-2.5 px-4 text-slate-600">{m.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 4. Real Subprocess Restart, Compression Retention & Lifecycle/RBAC Audit */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {rs && (
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
                  <GitBranch className="w-4 h-4 text-[#1E3A5F]" />
                  Real Process Restart Recall Verification
                </div>
                <div className="font-mono text-slate-700">
                  Parent PID {rs.parent_pid} → Cold Worker PID {rs.reader_pid} (distinct=
                  <strong>{String(rs.distinct_process)}</strong>)
                </div>
                <div className="font-mono text-slate-700">
                  Record: {rs.written_id} v{rs.version} · Source: {rs.source}
                </div>
                <div className={rs.recalled_from_disk ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                  Recalled from disk across process boundary: {rs.recalled_from_disk ? 'VERIFIED' : 'FAILED'}
                </div>
              </section>
            )}

            {comp && (
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
                  <Minimize2 className="w-4 h-4 text-[#1E3A5F]" />
                  Safe Compression &amp; Information Retention
                </div>
                <div className="font-mono text-slate-700 tabular-nums">
                  {comp.chars_before} → {comp.chars_after} chars (-{comp.compression_ratio_pct}%) · Anchors:{' '}
                  {comp.anchors_retained.length}/{comp.anchors_total} retained (
                  <strong>{comp.retention_pct}%</strong> retention, {comp.information_loss_pct}% loss)
                </div>
                <div className="text-slate-600">
                  Excluded restricted IDs: <span className="font-mono">{comp.excluded_ids.join(', ')}</span>
                </div>
                <div className="font-mono text-slate-700">
                  stale_fact_leaked={String(comp.stale_fact_leaked)} · restricted_secret_leaked=
                  {String(comp.restricted_secret_leaked)}
                </div>
              </section>
            )}
          </div>

          {lc && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
                <ShieldCheck className="w-4 h-4 text-[#1E3A5F]" />
                Correction, Deletion, Stale Knowledge, Preservation &amp; RBAC Audit
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 font-mono">
                <div className="border border-slate-200 rounded-lg p-2.5">
                  Correction supersedes v1: <strong>{String(lc.stale_v1_excluded_after_correction)}</strong> (v
                  {lc.correction_new_version})
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5">
                  Misleading record deleted: <strong>{String(lc.misleading_record_deleted)}</strong>
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5">
                  Meera delete private 403: <strong>{String(lc.meera_delete_private_blocked_403)}</strong>
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5">
                  Unrelated SHA-256 preserved: <strong>{String(lc.unrelated_records_preserved)}</strong> (
                  {lc.unrelated_before_sha256})
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5">
                  Meera blocked ({lc.meera_denied_count} denied): <strong>{String(lc.meera_restricted_blocked)}</strong>
                </div>
                <div className="border border-slate-200 rounded-lg p-2.5">
                  Farah Matter A blocked ({lc.farah_denied_count} denied):{' '}
                  <strong>{String(lc.farah_matter_a_blocked)}</strong>
                </div>
              </div>
            </section>
          )}

          {/* 5. Selective Learning from Success & Failure on Unfamiliar Request */}
          {sl && (
            <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
                  <BookOpen className="w-4 h-4 text-[#1E3A5F]" />
                  Selective Learning: Retained Failure &amp; Success Lessons Applied to Unfamiliar Request
                </div>
                <span className="font-mono text-emerald-700 font-semibold">
                  copied_matter_a_answer={String(sl.copied_matter_a_answer)}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {sl.selected_lessons.map((ls) => (
                  <div key={ls.id} className="border border-slate-200 rounded-lg p-3 space-y-1">
                    <div className="font-mono font-semibold text-slate-900">
                      {ls.id} · v{ls.version} · {ls.outcome}
                    </div>
                    <p className="text-slate-700 leading-relaxed">{ls.text}</p>
                    <div className="text-[11px] text-slate-400">Source: {ls.source}</div>
                  </div>
                ))}
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50">
                <div className="font-semibold text-slate-900 mb-1">
                  Unfamiliar Request ({sl.target_actor} · Matter {sl.target_matter})
                </div>
                <p className="text-slate-700">{sl.unfamiliar_request}</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="border border-slate-200 rounded-lg p-3">
                  <div className="font-semibold text-slate-700 mb-1">Without Selected Lessons</div>
                  <p className="text-slate-600 leading-relaxed">{sl.output_without_lessons}</p>
                </div>
                <div className="border border-emerald-200 bg-emerald-50/40 rounded-lg p-3">
                  <div className="font-semibold text-emerald-900 mb-1">
                    With Selected Lessons (behavior_changed={String(sl.behavior_changed)})
                  </div>
                  <p className="text-slate-800 leading-relaxed whitespace-pre-line">{sl.output_with_lessons}</p>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Persistent Memory Browser */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h3 className="text-sm font-semibold text-slate-900">Persistent Records</h3>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={showSuperseded}
                onChange={(e) => setShowSuperseded(e.target.checked)}
                className="rounded border-slate-300"
              />
              Show superseded
            </label>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter memory..."
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs w-48"
            />
            <button
              type="button"
              onClick={() => void loadMemory()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Filter
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {items.map((m) => (
            <div key={m.id} className="px-5 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50/40">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <span className="font-mono font-semibold text-slate-900">{m.id}</span>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono text-slate-600">
                    {m.key} v{m.version}
                  </span>
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-500">{m.kind}</span>
                  {m.outcome && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-[11px] text-slate-500">{m.outcome}</span>
                    </>
                  )}
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-500">{m.visibility.replace(/_/g, ' ')}</span>
                  <span className="text-slate-300">·</span>
                  <span className={m.status === 'superseded' ? 'text-amber-700 font-medium' : 'text-emerald-700'}>
                    {m.status}
                  </span>
                </div>
                <p className="text-sm text-slate-800 leading-relaxed">{m.text}</p>
                <div className="text-xs text-slate-400">
                  Source: {m.source} · Session: {m.session_id}
                  {m.supersedes_id ? ` · Supersedes ${m.supersedes_id}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleForget(m.id)}
                title="Forget / delete memory item"
                className="p-2 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
