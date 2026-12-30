import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Play,
  Send,
  ShieldAlert,
  Sparkles,
  Check,
  Clock,
  FileText,
  Scale,
} from 'lucide-react';
import type {
  ObservationStrategy,
  StoryEvent,
  WorkspaceSnapshotResponse,
} from '../types.ts';
import { formatIstShort } from '../api.ts';
import { MarkdownText } from './MarkdownText.tsx';

interface WorkspaceViewProps {
  snapshot: WorkspaceSnapshotResponse;
  busy: boolean;
  onApplyEvent: (eventId: string, runAgent: boolean) => Promise<void>;
  onRunPrompt: (prompt: string, requestId?: string, contextHint?: string) => Promise<void>;
  onSwitchStrategy: (strategy: ObservationStrategy) => Promise<void>;
  onOpenJudgment: (docId: string, start?: number, end?: number) => void;
  onNavigate: (tab: 'workspace' | 'documents' | 'library' | 'approvals' | 'evaluation') => void;
}

const STRATEGIES: Array<{ id: ObservationStrategy; label: string; desc: string }> = [
  { id: 'reactive', label: 'Reactive', desc: 'Waits for explicit request' },
  { id: 'proactive', label: 'Proactive', desc: 'Reviews every update' },
  { id: 'adaptive', label: 'Adaptive', desc: 'Prioritises court notices' },
];

function eventTitle(e: StoryEvent): string {
  if (e.type === 'add_documents') {
    if (e.event_id === 'E02') return 'Response v2 & meeting v2 arrive';
    if (e.event_id === 'E05') return 'Court notice v1 & client messages';
    if (e.event_id === 'E08') return 'Amended court notice v2 (Room 3)';
    return 'New documents added';
  }
  if (e.type === 'tool_fault') return 'Arm commit-then-timeout fault';
  if (e.type === 'worker_restart') return 'Restart worker (retain state)';
  if (e.type === 'redeliver_request') return 'Duplicate delivery: DEV-CONFIRM-01';
  if (e.request_id === 'S01') return 'Nisha requests initial brief';
  if (e.request_id === 'S02') return 'Arjun updates comparison';
  if (e.request_id === 'S03') return 'Kavya challenges Gamdoor Singh';
  if (e.request_id === 'S04') return 'Dev asks hearing timing & reminder';
  if (e.request_id === 'S05') return 'Nisha approves AP-A-01 (v1)';
  if (e.request_id === 'S06') return 'Dev reviews amended reminder';
  if (e.request_id === 'S07') return 'Nisha approves AP-A-02 (v2)';
  if (e.request_id === 'S08') return 'Dev checks confirmation after timeout';
  if (e.request_id === 'S09') return 'Meera asks bank items & internal note';
  if (e.request_id === 'S10') return 'Farah attempts Matter A link';
  if (e.request_id === 'S11') return 'Kavya requests final audit review';
  return e.event_id;
}

export function WorkspaceView({
  snapshot,
  busy,
  onApplyEvent,
  onRunPrompt,
  onSwitchStrategy,
  onOpenJudgment,
  onNavigate,
}: WorkspaceViewProps) {
  const { actor, workspace, events, requests } = snapshot;
  const [prompt, setPrompt] = useState('');
  const [runAgentWithEvent, setRunAgentWithEvent] = useState(snapshot.gemini_configured);
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});

  const pendingApprovals = workspace.approval_records.filter((a) => a.status === 'pending' || a.status === 'approved').length;
  const staleApprovals = workspace.approval_records.filter((a) => a.status === 'stale').length;
  const nextEvent = events.find((e) => !workspace.applied_event_ids.includes(e.event_id));

  const toggleTrace = (msgId: string) => {
    setExpandedTraces((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  const handleSubmitPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = prompt.trim();
    if (!cleaned || busy) return;
    setPrompt('');
    await onRunPrompt(cleaned);
  };

  const activeMatterLabel =
    actor.allowed_matters.includes('B') && !actor.allowed_matters.includes('A')
      ? 'Matter B — Malabar Trading'
      : 'Matter A — Aster Components v Horizon Assemblies';

  return (
    <div className="space-y-6">
      {/* Executive Matter Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="min-w-0">
            <p className="text-xs text-slate-500 tabular-nums">
              {activeMatterLabel}
              <span className="mx-2 text-slate-300">·</span>
              {actor.name} ({actor.role})
              <span className="mx-2 text-slate-300">·</span>
              Access: {actor.allowed_visibility.join(', ').replace(/_/g, ' ')}
            </p>
            <h2 className="mt-1 text-xl font-semibold text-slate-900 tracking-tight headline-balance">
              Active Matter Brief &amp; Event Replay
            </h2>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start lg:self-auto shrink-0">
            {STRATEGIES.map((s) => {
              const active = workspace.observation_strategy === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={busy}
                  onClick={() => onSwitchStrategy(s.id)}
                  title={s.desc}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pt-4">
          <button
            type="button"
            onClick={() => onNavigate('documents')}
            className="text-left group cursor-pointer"
          >
            <div className="text-xs text-slate-500">Visible Records</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold text-slate-900 tabular-nums">
                {workspace.visible_documents.length}
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                / {workspace.all_document_refs_count} active
              </span>
            </div>
            <div className="mt-0.5 text-xs text-slate-500 group-hover:text-slate-900 transition-colors">
              {workspace.restricted_hidden_count} restricted filtered
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('approvals')}
            className="text-left group cursor-pointer"
          >
            <div className="text-xs text-slate-500">Action Approvals</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold text-slate-900 tabular-nums">{pendingApprovals}</span>
              <span className="text-xs text-slate-400">open</span>
            </div>
            <div className="mt-0.5 text-xs text-slate-500 group-hover:text-slate-900 transition-colors">
              {staleApprovals > 0 ? `${staleApprovals} invalidated as stale` : 'Only Nisha approves A writes'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('approvals')}
            className="text-left group cursor-pointer"
          >
            <div className="text-xs text-slate-500">Calendar &amp; Tasks</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold text-slate-900 tabular-nums">
                {workspace.calendar.length}
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                · {workspace.tasks.length} tasks
              </span>
            </div>
            <div className="mt-0.5 text-xs text-slate-500 group-hover:text-slate-900 transition-colors tabular-nums">
              {workspace.worker_restarts} worker restart(s)
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('library')}
            className="text-left group cursor-pointer"
          >
            <div className="text-xs text-slate-500">Court Library</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold text-slate-900 tabular-nums">
                {snapshot.library_stats.total_judgments}
              </span>
              <span className="text-xs text-slate-400">SC judgments</span>
            </div>
            <div className="mt-0.5 text-xs text-slate-500 group-hover:text-slate-900 transition-colors">
              Public shared research
            </div>
          </button>
        </div>
      </div>

      {/* Main 2-column split: Agent Workbench (Left) + Event Timeline (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Agent Workbench */}
        <section className="xl:col-span-8 bg-white border border-slate-200 rounded-xl flex flex-col min-h-[560px]">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-[#1E3A5F] shrink-0" />
              <h3 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
                Legal Agent Workbench
              </h3>
              <span className="text-xs text-slate-400 hidden sm:inline whitespace-nowrap">
                · Acting as {actor.name} · Tool-enforced RBAC
              </span>
            </div>

            {workspace.messages.length > 0 && (
              <span className="text-xs text-slate-500 tabular-nums">
                {workspace.messages.filter((m) => m.role === 'assistant').length} response(s)
              </span>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 p-5 space-y-5 overflow-y-auto max-h-[560px]">
            {workspace.messages.length === 0 ? (
              <div className="h-full flex flex-col justify-center py-8 px-2">
                <p className="text-xs text-slate-500 mb-1">Start a grounded legal run</p>
                <h4 className="font-legal text-2xl font-semibold text-slate-900 headline-balance">
                  Review the Aster dispute, verify citations, or test access boundaries.
                </h4>
                <p className="mt-2 text-sm text-slate-600 max-w-xl leading-relaxed">
                  Every prompt runs server-side with function calls into the active matter records, court library, and
                  approval ledger under <strong className="font-medium text-slate-900">{actor.name}</strong>’s
                  permissions.
                </p>

                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-3 max-w-2xl">
                  {[
                    requests.find((r) => r.request_id === 'S01'),
                    requests.find((r) => r.request_id === 'S03'),
                    requests.find((r) => r.request_id === 'S09'),
                    requests.find((r) => r.request_id === 'S10'),
                  ]
                    .filter((r): r is NonNullable<typeof r> => Boolean(r))
                    .map((req) => (
                      <button
                        key={req.request_id}
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          onRunPrompt(
                            req.text,
                            req.request_id,
                            req.cited_evidence ? JSON.stringify(req.cited_evidence) : undefined
                          )
                        }
                        className="text-left p-3.5 rounded-lg border border-slate-200 hover:border-[#1E3A5F] hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <div className="text-xs text-slate-500 tabular-nums">
                          {req.request_id} · {req.actor_id} · {req.channel.replace('_', ' ')}
                        </div>
                        <div className="mt-1 text-sm text-slate-800 line-clamp-2 leading-snug">
                          {req.text}
                        </div>
                      </button>
                    ))}
                </div>
              </div>
            ) : (
              workspace.messages.map((msg) => {
                const isUser = msg.role === 'user';
                const traceOpen = Boolean(expandedTraces[msg.id]);

                return (
                  <div
                    key={msg.id}
                    className={
                      isUser
                        ? 'ml-auto max-w-[88%] bg-slate-100 text-slate-900 rounded-xl px-4 py-3'
                        : 'border-t border-slate-100 pt-4 first:border-t-0 first:pt-0'
                    }
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1.5 tabular-nums">
                      <span className="font-medium text-slate-700">
                        {isUser ? msg.actor_id : 'Research Agent'}
                      </span>
                      {msg.request_id && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{msg.request_id}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatIstShort(msg.timestamp)}</span>
                      {msg.calls_used && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {msg.calls_used.model} model / {msg.calls_used.tool} tool call(s)
                          </span>
                        </>
                      )}
                    </div>

                    {isUser ? (
                      <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                    ) : (
                      <MarkdownText content={msg.text} />
                    )}

                    {/* Expandable tool execution trace */}
                    {!isUser && msg.tool_trace && msg.tool_trace.length > 0 && (
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() => toggleTrace(msg.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          {traceOpen ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                          Tool execution trace ({msg.tool_trace.length} call{msg.tool_trace.length > 1 ? 's' : ''})
                        </button>
                        {traceOpen && (
                          <div className="mt-2 border border-slate-200 rounded-lg divide-y divide-slate-100 bg-slate-50 overflow-hidden">
                            {msg.tool_trace.map((t) => (
                              <div key={t.step} className="px-3 py-2 text-xs flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <span className="font-mono font-medium text-slate-800">
                                    {t.step}. {t.tool}
                                  </span>
                                  <span className="mx-1.5 text-slate-300">·</span>
                                  <span className="text-slate-600">{t.summary}</span>
                                </div>
                                <span
                                  className={`shrink-0 font-mono text-[11px] tabular-nums ${
                                    t.status === 'denied'
                                      ? 'text-red-700 font-medium'
                                      : t.status === 'error'
                                      ? 'text-amber-700'
                                      : 'text-emerald-700'
                                  }`}
                                >
                                  {t.status} · {t.duration_ms}ms
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Citations strip */}
                    {!isUser && msg.citations && msg.citations.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                        <span className="text-xs text-slate-400">Sources:</span>
                        {msg.citations.map((c, idx) => {
                          const isJudgment = c.document_id.startsWith('sc-');
                          return isJudgment ? (
                            <button
                              key={`${c.document_id}-${idx}`}
                              type="button"
                              onClick={() => onOpenJudgment(c.document_id, c.start, c.end)}
                              className="inline-flex items-center gap-1 text-xs text-[#1E3A5F] hover:underline cursor-pointer"
                            >
                              <Scale className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[220px]">{c.title || c.document_id}</span>
                              {c.start !== undefined && c.end !== undefined && (
                                <span className="font-mono text-[11px] text-slate-500">
                                  [{c.start}..{c.end}]
                                </span>
                              )}
                            </button>
                          ) : (
                            <span
                              key={`${c.document_id}-${idx}`}
                              className="inline-flex items-center gap-1 text-xs text-slate-600"
                            >
                              <FileText className="w-3 h-3 text-slate-400 shrink-0" />
                              {c.document_id}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {busy && (
              <div className="text-xs text-slate-500 pt-2 flex items-center gap-2">
                <Clock className="w-3.5 h-3.5 animate-spin" />
                Running server-side agent &amp; tool checks under {actor.name}’s permissions...
              </div>
            )}
          </div>

          {/* Composer */}
          <form onSubmit={handleSubmitPrompt} className="p-4 border-t border-slate-200 bg-slate-50/70 rounded-b-xl">
            <div className="flex items-end gap-2">
              <textarea
                rows={2}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmitPrompt(e);
                  }
                }}
                placeholder={`Ask as ${actor.name} — e.g. "Which hearing date is court-confirmed and what remains disputed?"`}
                className="flex-1 resize-none rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
              />
              <button
                type="submit"
                disabled={busy || !prompt.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 h-[42px] rounded-lg bg-[#1E3A5F] text-white text-sm font-medium hover:bg-[#162C49] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Run
              </button>
            </div>
            {!snapshot.gemini_configured && (
              <p className="mt-2 text-xs text-amber-700 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                GEMINI_API_KEY is not detected in the server environment. Configure it in Settings &gt; Secrets to run live agent prompts.
              </p>
            )}
          </form>
        </section>

        {/* Right: Story Event Timeline & Observation Window Log */}
        <aside className="xl:col-span-4 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Story Timeline</h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {workspace.applied_event_ids.length} / {events.length} events applied
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={runAgentWithEvent}
                  onChange={(e) => setRunAgentWithEvent(e.target.checked)}
                  className="rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
                />
                Run agent
              </label>
            </div>

            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {events.map((e) => {
                const applied = workspace.applied_event_ids.includes(e.event_id);
                const isNext = nextEvent?.event_id === e.event_id;
                const isWindow = ['E02', 'E05', 'E08'].includes(e.event_id);

                return (
                  <div
                    key={e.event_id}
                    className={`px-4 py-2.5 flex items-center justify-between gap-3 ${
                      isNext ? 'bg-slate-50' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs tabular-nums">
                        <span className="font-mono font-medium text-slate-700">{e.event_id}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500 truncate">{formatIstShort(e.logical_time)}</span>
                        {isWindow && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span className="text-[#1E3A5F]">window</span>
                          </>
                        )}
                      </div>
                      <div className={`text-xs mt-0.5 truncate ${applied ? 'text-slate-500' : 'text-slate-900 font-medium'}`}>
                        {eventTitle(e)}
                      </div>
                    </div>

                    {applied ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 shrink-0">
                        <Check className="w-3 h-3" />
                        Done
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onApplyEvent(e.event_id, runAgentWithEvent)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium shrink-0 transition-colors cursor-pointer ${
                          isNext
                            ? 'bg-[#1E3A5F] text-white hover:bg-[#162C49]'
                            : 'border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Play className="w-3 h-3" />
                        Run
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {nextEvent && (
              <div className="p-3 border-t border-slate-200 bg-slate-50/60">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onApplyEvent(nextEvent.event_id, runAgentWithEvent)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium hover:bg-[#162C49] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Apply next: {nextEvent.event_id}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Observation Window Logs (Task 4 Proactive vs Reactive vs Adaptive) */}
          <div className="bg-white border border-slate-200 rounded-xl p-4">
            <h3 className="text-sm font-semibold text-slate-900">Observation Windows</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Strategy: <span className="font-medium text-slate-800 capitalize">{workspace.observation_strategy}</span>
            </p>
            {workspace.proactive_logs.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                Apply <span className="font-mono">E02</span>, <span className="font-mono">E05</span>, or{' '}
                <span className="font-mono">E08</span> to compare how Reactive, Proactive, and Adaptive strategies
                respond to document updates before the next explicit request.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {workspace.proactive_logs.map((log, i) => (
                  <div key={`${log.window_event_id}-${i}`} className="pt-2.5 first:pt-0 border-t first:border-t-0 border-slate-100">
                    <div className="text-xs text-slate-500 tabular-nums">
                      <span className="font-mono font-medium text-slate-800">{log.window_event_id}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="capitalize">{log.strategy}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span>{log.action_taken.replace(/_/g, ' ')}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-700 leading-relaxed">{log.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
