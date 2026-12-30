import React, { useState } from 'react';
import {
  Scale,
  Download,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ExternalLink,
  Search,
} from 'lucide-react';
import { MarkdownText } from './MarkdownText.tsx';

interface CitedAuthority {
  document_id: string;
  title: string;
  decision_date: string;
  citations: string;
  role: 'supporting' | 'contrary_or_limiting';
  binding_status: 'binding_sc_on_point' | 'sc_distinguishable_context';
  source_version: string;
  start: number;
  end: number;
  excerpt: string;
  reasoning_vs_submission: string;
  distinction: string;
}

interface ClaimCheck {
  claim: string;
  status: 'Supported' | 'Partially Supported' | 'Unsupported';
  source_ref: string;
  reason: string;
}

interface InvestigationReport {
  question_id: string;
  question: string;
  supporting_authorities: CitedAuthority[];
  contrary_authorities: CitedAuthority[];
  party_assertions: string[];
  established_facts: string[];
  unresolved_gaps: string[];
  claim_checks: ClaimCheck[];
  synthesis: string;
  latency_ms: number;
  tokens_estimated: number;
}

interface ComparisonRow {
  question_id: string;
  strategy: string;
  label: string;
  results_count: number;
  has_kalathia: boolean;
  has_gamdoor_qualified: boolean;
  contrary_coverage: number;
  citation_offset_accuracy: number;
  supported_claim_accuracy: number;
  unsupported_claim_rate: number;
  authority_relevance: number;
  latency_ms: number;
  tokens_estimated: number;
}

interface EvidenceIntegrityTest {
  id: string;
  name: string;
  passed: boolean;
  detail: string;
  provenance_refs: string[];
}

interface EvidenceSuiteResult {
  run_at: string;
  passed: number;
  total: number;
  tests: EvidenceIntegrityTest[];
}

export function InvestigationView({
  onOpenJudgment,
}: {
  onOpenJudgment: (docId: string, start?: number, end?: number) => void;
}) {
  const [selectedQ, setSelectedQ] = useState<'R01' | 'R02' | 'R03'>('R01');
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<InvestigationReport | null>(null);
  const [comparing, setComparing] = useState(false);
  const [comparison, setComparison] = useState<{ run_at: string; rows: ComparisonRow[] } | null>(null);
  const [testingEvidence, setTestingEvidence] = useState(false);
  const [evidenceSuite, setEvidenceSuite] = useState<EvidenceSuiteResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runInvestigate = async (qid: 'R01' | 'R02' | 'R03') => {
    setSelectedQ(qid);
    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/task3/investigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: qid }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Investigation failed');
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Investigation failed.');
    } finally {
      setRunning(false);
    }
  };

  const runCompare = async () => {
    setComparing(true);
    setError(null);
    try {
      const res = await fetch('/api/task3/compare', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Comparison failed');
      setComparison(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  const runEvidenceTests = async () => {
    setTestingEvidence(true);
    setError(null);
    try {
      const res = await fetch('/api/task3/evidence-tests', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Evidence integrity tests failed');
      setEvidenceSuite(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evidence integrity tests failed.');
    } finally {
      setTestingEvidence(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Task 3 · Balanced Legal Investigation</h2>
            <p className="text-xs text-slate-500 mt-1">
              Investigates R01–R03 with verified supporting AND contrary/limiting authorities, openable exact character
              offsets, party-submission vs court-holding separation, and S1–S4 retrieval comparison.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={testingEvidence}
              onClick={runEvidenceTests}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {testingEvidence ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scale className="w-3.5 h-3.5" />}
              Run evidence tests
            </button>
            <button
              type="button"
              disabled={comparing}
              onClick={runCompare}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {comparing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              Compare S1–S4 retrieval
            </button>
            {comparison && (
              <a
                href="/api/experiments/task3"
                download="task3_investigation_results.json"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          {(['R01', 'R02', 'R03'] as const).map((qid) => (
            <button
              key={qid}
              type="button"
              disabled={running}
              onClick={() => void runInvestigate(qid)}
              className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                selectedQ === qid && report
                  ? 'bg-[#1E3A5F] text-white'
                  : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
              }`}
            >
              {running && selectedQ === qid ? 'Investigating…' : `Investigate ${qid}`}
            </button>
          ))}
        </div>
        {error && <p className="text-xs text-red-700">{error}</p>}
      </section>

      {report && (
        <div className="space-y-6">
          {/* Synthesis */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
            <div className="text-xs text-slate-500 tabular-nums">
              <span className="font-mono font-semibold text-slate-900">{report.question_id}</span>
              <span className="mx-1.5 text-slate-300">·</span>
              <span>{report.supporting_authorities.length} supporting</span>
              <span className="mx-1.5 text-slate-300">·</span>
              <span>{report.contrary_authorities.length} contrary / limiting</span>
              <span className="mx-1.5 text-slate-300">·</span>
              <span>{report.latency_ms}ms</span>
            </div>
            <p className="text-sm font-medium text-slate-900">{report.question}</p>
            <div className="pt-2 border-t border-slate-100">
              <MarkdownText content={report.synthesis} />
            </div>
          </section>

          {/* Supporting vs Contrary Authorities Side-by-Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-emerald-900">Supporting Authorities</h3>
              </div>
              <div className="divide-y divide-slate-100">
                {report.supporting_authorities.map((a) => (
                  <div key={a.document_id} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenJudgment(a.document_id, a.start, a.end)}
                        className="font-legal text-sm font-semibold text-[#1E3A5F] hover:underline text-left inline-flex items-center gap-1 cursor-pointer"
                      >
                        {a.title}
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </button>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                        [{a.start}..{a.end}]
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {a.decision_date} · {a.binding_status.replace(/_/g, ' ')} · {a.reasoning_vs_submission.replace(/_/g, ' ')} · {a.source_version}
                    </div>
                    <blockquote className="font-legal text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg leading-relaxed">
                      &ldquo;{a.excerpt}&rdquo;
                    </blockquote>
                    <p className="text-xs text-slate-600 leading-relaxed">{a.distinction}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200">
                <h3 className="text-sm font-semibold text-amber-900">Contrary &amp; Limiting Authorities</h3>
              </div>
              <div className="divide-y divide-slate-100">
                {report.contrary_authorities.map((a) => (
                  <div key={a.document_id} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenJudgment(a.document_id, a.start, a.end)}
                        className="font-legal text-sm font-semibold text-[#1E3A5F] hover:underline text-left inline-flex items-center gap-1 cursor-pointer"
                      >
                        {a.title}
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </button>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                        [{a.start}..{a.end}]
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {a.decision_date} · {a.binding_status.replace(/_/g, ' ')} · {a.reasoning_vs_submission.replace(/_/g, ' ')} · {a.source_version}
                    </div>
                    <blockquote className="font-legal text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg leading-relaxed">
                      &ldquo;{a.excerpt}&rdquo;
                    </blockquote>
                    <p className="text-xs text-slate-600 leading-relaxed">{a.distinction}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Claim Checks */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h3 className="text-sm font-semibold text-slate-900">Claim Support Evaluation</h3>
            </div>
            <div className="divide-y divide-slate-100">
              {report.claim_checks.map((c, idx) => (
                <div key={idx} className="px-5 py-3.5 flex items-start gap-3">
                  {c.status === 'Supported' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                  ) : c.status === 'Partially Supported' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                  ) : (
                    <XCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
                  )}
                  <div className="text-xs space-y-1">
                    <div className="text-sm text-slate-900 font-medium">{c.claim}</div>
                    <div className="text-slate-600">
                      <strong className="text-slate-800">{c.status}</strong> · Source: <span className="font-mono">{c.source_ref}</span> — {c.reason}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Party Assertions vs Established Facts vs Gaps */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { title: 'Party Assertions', items: report.party_assertions },
              { title: 'Established Facts', items: report.established_facts },
              { title: 'Unresolved Evidence Gaps', items: report.unresolved_gaps },
            ].map((col) => (
              <section key={col.title} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">{col.title}</h3>
                <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed list-disc pl-4">
                  {col.items.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}

      {/* Evidence Integrity Test Suite */}
      {evidenceSuite && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Standalone Evidence Integrity Checks
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {evidenceSuite.passed}/{evidenceSuite.total} passed · Duplicate claim rejection, fact merging, payment-date &amp; M06 provenance
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-emerald-800 tabular-nums shrink-0">
              {evidenceSuite.passed}/{evidenceSuite.total}
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {evidenceSuite.tests.map((t) => (
              <div key={t.id} className="px-5 py-3.5 flex items-start gap-3">
                {t.passed ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-red-700 mt-0.5 shrink-0" />
                )}
                <div className="text-xs space-y-1 min-w-0">
                  <div className="text-sm text-slate-900 font-medium">
                    <span className="font-mono text-xs text-slate-500 mr-2">{t.id}</span>
                    {t.name}
                  </div>
                  <p className="text-slate-600 leading-relaxed">{t.detail}</p>
                  {t.provenance_refs.length > 0 && (
                    <div className="text-[11px] font-mono text-slate-500 break-words">
                      Refs: {t.provenance_refs.join(' · ')}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* S1-S4 Retrieval Strategy Comparison Table */}
      {comparison && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Retrieval &amp; Investigation Strategy Comparison (S1–S4 across R01–R03)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              Saved to data/.experiments/task3_latest.json
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Question</th>
                  <th className="py-2.5 px-4 font-medium">Strategy</th>
                  <th className="py-2.5 px-4 font-medium text-right">Hits</th>
                  <th className="py-2.5 px-4 font-medium text-right">Contrary</th>
                  <th className="py-2.5 px-4 font-medium text-right">Offsets</th>
                  <th className="py-2.5 px-4 font-medium text-right">Sup. Acc.</th>
                  <th className="py-2.5 px-4 font-medium text-right">Unsup.</th>
                  <th className="py-2.5 px-4 font-medium text-right">Relevance</th>
                  <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                  <th className="py-2.5 px-4 font-medium text-right">Tokens</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {comparison.rows.map((r, i) => (
                  <tr key={`${r.question_id}-${r.strategy}-${i}`} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{r.question_id}</td>
                    <td className="py-2.5 px-4 text-slate-800 whitespace-nowrap">{r.label}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.results_count}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.contrary_coverage}%</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.citation_offset_accuracy}%</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.supported_claim_accuracy}%</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.unsupported_claim_rate}%</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.authority_relevance}%</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.latency_ms}ms</td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-700">{r.tokens_estimated}</td>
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
