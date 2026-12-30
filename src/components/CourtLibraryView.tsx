import React, { useEffect, useState } from 'react';
import { Search, Scale, CheckCircle2, AlertTriangle, XCircle, Loader2 } from 'lucide-react';
import type { JudgmentDetail, JudgmentSummary } from '../types.ts';
import { fetchJudgment, searchLibrary, verifyPassage } from '../api.ts';

interface CourtLibraryViewProps {
  initialTarget?: { docId: string; start?: number; end?: number } | null;
  geminiConfigured: boolean;
}

type DetailTab = 'summary' | 'passage' | 'full';

export function CourtLibraryView({ initialTarget, geminiConfigured }: CourtLibraryViewProps) {
  const [query, setQuery] = useState('no dues certificate');
  const [sortBy, setSortBy] = useState<'relevance' | 'date_desc' | 'date_asc'>('relevance');
  const [results, setResults] = useState<JudgmentSummary[]>([]);
  const [totalLibrary, setTotalLibrary] = useState(230);
  const [loadingList, setLoadingList] = useState(false);

  const [selected, setSelected] = useState<
    (JudgmentDetail & {
      offset_slice: {
        start: number;
        end: number;
        passage: string;
        context_before: string;
        context_after: string;
      } | null;
    }) | null
  >(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>('summary');

  // Claim verification inputs
  const [startOffset, setStartOffset] = useState('5252');
  const [endOffset, setEndOffset] = useState('5408');
  const [proposition, setProposition] = useState(
    'A no-dues certificate always bars any further payment claim in commercial contracts.'
  );
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<{
    verdict: 'Supported' | 'Partially Supported' | 'Not Supported';
    explanation: string;
    key_qualification: string;
    excerpt: string;
  } | null>(null);

  const loadList = async (q: string, sort: 'relevance' | 'date_desc' | 'date_asc') => {
    setLoadingList(true);
    try {
      const data = await searchLibrary({ q, sort, limit: 40 });
      setResults(data.results);
      setTotalLibrary(data.total_library);
    } finally {
      setLoadingList(false);
    }
  };

  const openJudgment = async (docId: string, start?: number, end?: number) => {
    setLoadingDetail(true);
    setVerdict(null);
    setVerifyError(null);
    try {
      const detail = await fetchJudgment(docId, start, end);
      setSelected(detail);
      if (start !== undefined && end !== undefined) {
        setStartOffset(String(start));
        setEndOffset(String(end));
        setDetailTab('passage');
      } else {
        const s = 0;
        const e = Math.min(400, detail.text.length);
        setStartOffset(String(s));
        setEndOffset(String(e));
        setDetailTab('summary');
      }
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    void loadList(query, sortBy);
  }, [sortBy]);

  useEffect(() => {
    if (initialTarget?.docId) {
      void openJudgment(initialTarget.docId, initialTarget.start, initialTarget.end);
    } else {
      // Default to Kalathia lead so lawyers immediately see rich content
      void openJudgment('sc-efbf193a24e75f12');
    }
  }, [initialTarget]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void loadList(query, sortBy);
  };

  const handleVerify = async () => {
    if (!selected || verifying) return;
    setVerifying(true);
    setVerifyError(null);
    setVerdict(null);
    try {
      const s = Number(startOffset);
      const e = Number(endOffset);
      const res = await verifyPassage({
        document_id: selected.document_id,
        start: s,
        end: e,
        proposition,
      });
      setVerdict(res);
      const refreshed = await fetchJudgment(selected.document_id, s, e);
      setSelected(refreshed);
      setDetailTab('passage');
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifying(false);
    }
  };

  const quickSliceStart = Math.max(0, Number(startOffset) || 0);
  const quickSliceEnd = Math.max(quickSliceStart, Number(endOffset) || 0);
  const liveSlice = selected ? selected.text.slice(quickSliceStart, quickSliceEnd) : '';

  return (
    <div className="space-y-5">
      {/* Search & Quick Anchors Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search all ${totalLibrary} Supreme Court judgments by title, citation, bench, or text…`}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'relevance' | 'date_desc' | 'date_asc')}
            className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-700 bg-white focus:outline-none focus:border-[#1E3A5F]"
          >
            <option value="relevance">Sort: Relevance</option>
            <option value="date_desc">Sort: Newest first</option>
            <option value="date_asc">Sort: Oldest first</option>
          </select>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-sm font-medium hover:bg-[#162C49] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <span className="text-slate-500">Quick authorities:</span>
          <button
            type="button"
            onClick={() => {
              setProposition('A no-dues certificate always bars any further payment claim in commercial contracts.');
              void openJudgment('sc-012e230ed552c956', 5252, 5408);
            }}
            className="text-[#1E3A5F] hover:underline cursor-pointer"
          >
            Gamdoor Singh [5252..5408] (R01 challenge passage)
          </button>
          <button
            type="button"
            onClick={() => void openJudgment('sc-efbf193a24e75f12')}
            className="text-[#1E3A5F] hover:underline cursor-pointer"
          >
            Kalathia Engineering (R01 seed)
          </button>
          <button
            type="button"
            onClick={() => {
              setQuery('coercion economic duress full and final');
              void loadList('coercion economic duress full and final', sortBy);
            }}
            className="text-[#1E3A5F] hover:underline cursor-pointer"
          >
            Search: coercion / full-and-final
          </button>
        </div>
      </div>

      {/* Main Split: Results List + Reader/Verifier */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Judgment Results</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {loadingList ? 'Searching…' : `${results.length} of ${totalLibrary}`}
            </span>
          </div>

          <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
            {results.map((item) => {
              const active = selected?.document_id === item.document_id;
              return (
                <button
                  key={item.document_id}
                  type="button"
                  onClick={() => void openJudgment(item.document_id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                    active ? 'bg-slate-100' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="font-legal text-sm font-semibold text-slate-900 leading-snug">
                    {item.title}
                  </div>
                  <div className="mt-1 text-xs text-slate-500 tabular-nums">
                    {item.decision_date}
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="font-mono">{item.document_id}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    {item.word_count.toLocaleString()} words
                  </div>
                  {item.excerpt && (
                    <p className="mt-1.5 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {item.excerpt}
                    </p>
                  )}
                </button>
              );
            })}
            {!loadingList && results.length === 0 && (
              <div className="p-8 text-center text-sm text-slate-500">
                No judgments matched &ldquo;{query}&rdquo;. Try broader terms like <span className="font-mono">settlement</span> or <span className="font-mono">arbitration</span>.
              </div>
            )}
          </div>
        </section>

        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden min-h-[560px]">
          {loadingDetail ? (
            <div className="p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading clean_v1 judgment text…
            </div>
          ) : selected ? (
            <>
              <div className="p-5 border-b border-slate-200">
                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5 tabular-nums">
                  <Scale className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>{selected.court}</span>
                  <span className="text-slate-300">·</span>
                  <span>{selected.decision_date}</span>
                  <span className="text-slate-300">·</span>
                  <span className="font-mono">{selected.source_version}</span>
                </div>
                <h2 className="font-legal text-xl font-semibold text-slate-900 headline-balance">
                  {selected.title}
                </h2>
                {selected.citations && (
                  <p className="mt-1 text-xs text-slate-600 leading-relaxed">{selected.citations}</p>
                )}
                {selected.bench && (
                  <p className="mt-0.5 text-xs text-slate-500">Bench: {selected.bench}</p>
                )}

                <div className="mt-4 flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                  {(
                    [
                      { id: 'summary', label: 'Summary & Outcome' },
                      { id: 'passage', label: 'Passage Check' },
                      { id: 'full', label: 'Full Text' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDetailTab(t.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        detailTab === t.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-5">
                {detailTab === 'summary' && (
                  <div className="space-y-5">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-500 mb-1.5">Conclusion / Holding</h3>
                      <p className="font-legal text-[15px] text-slate-900 leading-relaxed">
                        {selected.conclusion || 'No pre-extracted conclusion recorded for this judgment.'}
                      </p>
                    </div>
                    <div className="border-t border-slate-100 pt-4">
                      <h3 className="text-xs font-semibold text-slate-500 mb-1.5">
                        Abstractive Summary
                      </h3>
                      <p className="font-legal text-sm text-slate-700 leading-[1.7]">
                        {selected.abstractive_summary || 'No summary available — inspect the Full Text tab.'}
                      </p>
                    </div>
                    <div className="border-t border-slate-100 pt-4 text-xs text-slate-500 font-mono tabular-nums break-all">
                      ID: {selected.document_id} · Length: {selected.text.length.toLocaleString()} chars · SHA-256:{' '}
                      {selected.text_sha256}
                    </div>
                  </div>
                )}

                {detailTab === 'passage' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <label className="text-xs text-slate-600">
                        Start offset
                        <input
                          type="number"
                          min={0}
                          max={selected.text.length}
                          value={startOffset}
                          onChange={(e) => setStartOffset(e.target.value)}
                          className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 tabular-nums"
                        />
                      </label>
                      <label className="text-xs text-slate-600">
                        End offset
                        <input
                          type="number"
                          min={0}
                          max={selected.text.length}
                          value={endOffset}
                          onChange={(e) => setEndOffset(e.target.value)}
                          className="mt-1 w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono text-xs text-slate-900 tabular-nums"
                        />
                      </label>
                      <div className="col-span-2 flex items-end text-xs text-slate-500 pb-2 tabular-nums">
                        Max length: {selected.text.length.toLocaleString()} Unicode chars (clean_v1)
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
                      <div className="text-xs text-slate-500 mb-1.5 font-mono tabular-nums">
                        Exact slice [{quickSliceStart}..{quickSliceEnd}]
                      </div>
                      <p className="font-legal text-sm text-slate-900 leading-relaxed whitespace-pre-wrap">
                        {liveSlice || '(Adjust start/end offsets to highlight a passage.)'}
                      </p>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-slate-100">
                      <label className="block text-xs font-medium text-slate-700">
                        Test whether this passage (read in context) supports the proposition:
                      </label>
                      <textarea
                        rows={2}
                        value={proposition}
                        onChange={(e) => setProposition(e.target.value)}
                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#1E3A5F]"
                      />
                      <button
                        type="button"
                        disabled={verifying || !geminiConfigured || !liveSlice}
                        onClick={handleVerify}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium hover:bg-[#162C49] disabled:opacity-45 transition-colors cursor-pointer"
                      >
                        {verifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                        Verify passage claim with Gemini
                      </button>
                      {verifyError && <p className="text-xs text-red-700">{verifyError}</p>}
                    </div>

                    {verdict && (
                      <div
                        className={`rounded-lg border p-4 space-y-2 ${
                          verdict.verdict === 'Supported'
                            ? 'bg-emerald-50/60 border-emerald-200'
                            : verdict.verdict === 'Partially Supported'
                            ? 'bg-amber-50/60 border-amber-200'
                            : 'bg-red-50/60 border-red-200'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                          {verdict.verdict === 'Supported' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                          ) : verdict.verdict === 'Partially Supported' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-700" />
                          ) : (
                            <XCircle className="w-4 h-4 text-red-700" />
                          )}
                          Verdict: {verdict.verdict}
                        </div>
                        <p className="text-sm text-slate-800 leading-relaxed">{verdict.explanation}</p>
                        <p className="text-xs text-slate-600 pt-1 border-t border-slate-200/70">
                          <strong className="font-medium text-slate-800">Key qualification:</strong>{' '}
                          {verdict.key_qualification}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {detailTab === 'full' && (
                  <pre className="font-legal text-sm text-slate-800 whitespace-pre-wrap leading-[1.75] max-h-[540px] overflow-y-auto pr-2">
                    {selected.text}
                  </pre>
                )}
              </div>
            </>
          ) : (
            <div className="p-10 text-center text-sm text-slate-500">
              Select a judgment to read its summary, conclusion, or verify an exact character-offset passage.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
