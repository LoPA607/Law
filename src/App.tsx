import React, { useEffect, useState } from 'react';
import {
  Briefcase,
  FileText,
  Scale,
  ShieldCheck,
  FlaskConical,
  GitBranch,
  Database,
  SearchCode,
  BellRing,
  ClipboardCheck,
  RotateCcw,
  ArrowRight,
  Menu,
  X,
} from 'lucide-react';
import type {
  ObservationStrategy,
  ResearchQuestion,
  WorkspaceSnapshotResponse,
} from './types.ts';
import {
  applyStoryEvent,
  approveAction,
  executeAction,
  fetchWorkspace,
  formatIstShort,
  resetWorkspace,
  runAgentPrompt,
  simulateRestart,
  switchActor,
  switchStrategy,
  toggleArmedFault,
} from './api.ts';
import { WorkspaceView } from './components/WorkspaceView.tsx';
import { DocumentsView } from './components/DocumentsView.tsx';
import { CourtLibraryView } from './components/CourtLibraryView.tsx';
import { ApprovalsView } from './components/ApprovalsView.tsx';
import { EvaluationView } from './components/EvaluationView.tsx';
import { OrchestrationView } from './components/OrchestrationView.tsx';
import { MemoryView } from './components/MemoryView.tsx';
import { InvestigationView } from './components/InvestigationView.tsx';
import { Task4View } from './components/Task4View.tsx';
import { Task5View } from './components/Task5View.tsx';

type ActiveTab =
  | 'workspace'
  | 'documents'
  | 'library'
  | 'orchestration'
  | 'memory'
  | 'investigation'
  | 'task4'
  | 'task5'
  | 'approvals'
  | 'evaluation';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'workspace', label: 'Matter & Replay', icon: Briefcase },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'library', label: 'Court Library', icon: Scale },
  { id: 'orchestration', label: 'Task 1 · Orchestration', icon: GitBranch },
  { id: 'memory', label: 'Task 2 · Memory', icon: Database },
  { id: 'investigation', label: 'Task 3 · Investigation', icon: SearchCode },
  { id: 'task4', label: 'Task 4 · Proactive', icon: BellRing },
  { id: 'task5', label: 'Task 5 · Evaluation', icon: ClipboardCheck },
  { id: 'approvals', label: 'Approvals & Ledger', icon: ShieldCheck },
  { id: 'evaluation', label: 'Checks (C01–C12)', icon: FlaskConical },
];

export default function App() {
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshotResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('workspace');
  const [busy, setBusy] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [actionNotice, setActionNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [libraryTarget, setLibraryTarget] = useState<{ docId: string; start?: number; end?: number } | null>(null);

  useEffect(() => {
    fetchWorkspace()
      .then((data) => {
        setSnapshot(data);
        setLoading(false);
      })
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : 'Unable to load workspace.');
        setLoading(false);
      });
  }, []);

  const showNotice = (tone: 'ok' | 'warn' | 'error', text: string) => {
    setActionNotice({ tone, text });
  };

  const handleSwitchActor = async (actorId: string) => {
    setBusy(true);
    setActionNotice(null);
    try {
      const next = await switchActor(actorId);
      setSnapshot(next);
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchStrategy = async (strategy: ObservationStrategy) => {
    setBusy(true);
    try {
      const next = await switchStrategy(strategy);
      setSnapshot(next);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setActionNotice(null);
    try {
      const fresh = await resetWorkspace();
      setSnapshot(fresh);
      showNotice('ok', 'Workspace reset to initial April 6, 2026 state.');
    } finally {
      setBusy(false);
    }
  };

  const handleApplyEvent = async (eventId: string, runAgent: boolean) => {
    setBusy(true);
    setActionNotice(null);
    try {
      const res = await applyStoryEvent({ event_id: eventId, run_agent: runAgent });
      setSnapshot(res.snapshot);
      showNotice(res.applied.duplicate ? 'warn' : 'ok', `${res.event.event_id}: ${res.applied.summary}`);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Failed to apply event.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunPrompt = async (prompt: string, requestId?: string, contextHint?: string) => {
    setBusy(true);
    setActionNotice(null);
    try {
      const res = await runAgentPrompt({ prompt, request_id: requestId, context_hint: contextHint });
      setSnapshot(res.snapshot);
    } catch (err) {
      showNotice('error', err instanceof Error ? err.message : 'Agent request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunResearchQuestion = async (q: ResearchQuestion) => {
    setActiveTab('workspace');
    const hint = [
      q.seed_document_ids.length ? `Seed judgments: ${q.seed_document_ids.join(', ')}` : '',
      q.offered_passage
        ? `Offered passage to test: ${q.offered_passage.document_id} [${q.offered_passage.start}..${q.offered_passage.end}]`
        : '',
      `Context versions: ${q.context_versions.join(', ')}`,
    ]
      .filter(Boolean)
      .join(' | ');
    await handleRunPrompt(q.question, q.question_id, hint);
  };

  const handleApprove = async (approvalId: string) => {
    setBusy(true);
    try {
      const res = await approveAction(approvalId);
      setSnapshot(res.snapshot);
      showNotice(res.ok ? 'ok' : 'error', res.message);
    } finally {
      setBusy(false);
    }
  };

  const handleExecute = async (approvalId: string, deliveryId?: string) => {
    setBusy(true);
    try {
      const res = await executeAction(approvalId, deliveryId);
      setSnapshot(res.snapshot);
      const tone =
        res.status === 'committed'
          ? 'ok'
          : res.status === 'reconciled_duplicate' || res.status === 'fault_timeout_after_commit'
          ? 'warn'
          : 'error';
      showNotice(tone, res.message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleFault = async (armed: boolean) => {
    setBusy(true);
    try {
      const next = await toggleArmedFault(armed);
      setSnapshot(next);
      showNotice(
        armed ? 'warn' : 'ok',
        armed
          ? 'Armed F-COMMIT-01: next hearing reminder write will commit, then simulate timeout.'
          : 'Disarmed timeout fault.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRestart = async () => {
    setBusy(true);
    try {
      const next = await simulateRestart();
      setSnapshot(next);
      showNotice('ok', 'Worker restarted. Calendar records, approvals, and ledger preserved from durable snapshot.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenJudgment = (docId: string, start?: number, end?: number) => {
    setLibraryTarget({ docId, start, end });
    setActiveTab('library');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-600">
        Loading Mehta &amp; Rao Legal workspace…
      </div>
    );
  }

  if (loadError || !snapshot) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center">
          <h1 className="text-base font-semibold text-slate-900">Unable to load workspace</h1>
          <p className="mt-2 text-sm text-slate-600">{loadError || 'No response from server.'}</p>
        </div>
      </div>
    );
  }

  const nextEvent = snapshot.events.find(
    (e) => !snapshot.workspace.applied_event_ids.includes(e.event_id)
  );
  const currentTabLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Workspace';

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-5 h-16 flex items-center gap-2.5 border-b border-slate-200 shrink-0">
        <div className="w-7 h-7 rounded-md bg-[#1E3A5F] text-white flex items-center justify-center shrink-0">
          <Scale className="w-4 h-4" />
        </div>
        <span className="font-legal text-lg font-semibold text-slate-900 tracking-tight whitespace-nowrap">
          Mehta &amp; Rao
        </span>
      </div>

      <nav className="p-3 space-y-1 flex-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#1E3A5F] text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Trusted Actor Context Switcher (RBAC) */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3 shrink-0">
        <div>
          <label htmlFor="actor-select" className="block text-xs font-medium text-slate-600 mb-1.5">
            Active actor (RBAC scope)
          </label>
          <select
            id="actor-select"
            value={snapshot.actor.actor_id}
            disabled={busy}
            onChange={(e) => void handleSwitchActor(e.target.value)}
            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:border-[#1E3A5F]"
          >
            {snapshot.actors.map((a) => (
              <option key={a.actor_id} value={a.actor_id}>
                {a.name} — Matter {a.matter}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-xs text-slate-500 leading-snug">
            {snapshot.actor.role} · {snapshot.actor.employer}
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleReset}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset scenario state
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[252px] shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[268px] bg-white h-full border-r border-slate-200 relative">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </div>
          <div
            className="flex-1 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb — Simulated Clock — Primary Action */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100 shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">
                {snapshot.actor.matter === 'B' ? 'Matter B' : 'Matter A'}
              </span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 whitespace-nowrap truncate">
                {currentTabLabel}
              </h1>
            </div>
          </div>

          <div className="hidden md:block text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
            {formatIstShort(snapshot.workspace.clock)} IST
          </div>

          <div className="shrink-0">
            {nextEvent ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApplyEvent(nextEvent.event_id, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium hover:bg-[#162C49] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Step {nextEvent.event_id}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Replay
              </button>
            )}
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {actionNotice && activeTab !== 'approvals' && (
            <div
              className={`mb-5 px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                actionNotice.tone === 'ok'
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                  : actionNotice.tone === 'warn'
                  ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                  : 'bg-red-50/70 border-red-200 text-red-900'
              }`}
            >
              <span>{actionNotice.text}</span>
              <button
                type="button"
                onClick={() => setActionNotice(null)}
                className="text-current opacity-60 hover:opacity-100 shrink-0 cursor-pointer"
                aria-label="Dismiss notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'workspace' && (
            <WorkspaceView
              snapshot={snapshot}
              busy={busy}
              onApplyEvent={handleApplyEvent}
              onRunPrompt={handleRunPrompt}
              onSwitchStrategy={handleSwitchStrategy}
              onOpenJudgment={handleOpenJudgment}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'documents' && <DocumentsView snapshot={snapshot} />}

          {activeTab === 'library' && (
            <CourtLibraryView
              initialTarget={libraryTarget}
              geminiConfigured={snapshot.gemini_configured}
            />
          )}

          {activeTab === 'orchestration' && <OrchestrationView />}

          {activeTab === 'memory' && <MemoryView actor={snapshot.actor} />}

          {activeTab === 'investigation' && (
            <InvestigationView onOpenJudgment={handleOpenJudgment} />
          )}

          {activeTab === 'task4' && (
            <Task4View onOpenApprovals={() => setActiveTab('approvals')} />
          )}

          {activeTab === 'task5' && <Task5View />}

          {activeTab === 'approvals' && (
            <ApprovalsView
              snapshot={snapshot}
              busy={busy}
              onApprove={handleApprove}
              onExecute={handleExecute}
              onToggleFault={handleToggleFault}
              onRestart={handleRestart}
              actionNotice={actionNotice}
            />
          )}

          {activeTab === 'evaluation' && (
            <EvaluationView
              snapshot={snapshot}
              busy={busy}
              onRunResearchQuestion={handleRunResearchQuestion}
            />
          )}
        </main>
      </div>
    </div>
  );
}
