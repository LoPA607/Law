import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Play,
  RefreshCw,
  CopyCheck,
  Zap,
  Calendar,
  ShieldAlert,
} from 'lucide-react';
import type { WorkspaceSnapshotResponse } from '../types.ts';
import { formatIstShort } from '../api.ts';

interface ApprovalsViewProps {
  snapshot: WorkspaceSnapshotResponse;
  busy: boolean;
  onApprove: (approvalId: string) => Promise<void>;
  onExecute: (approvalId: string, deliveryId?: string) => Promise<void>;
  onToggleFault: (armed: boolean) => Promise<void>;
  onRestart: () => Promise<void>;
  actionNotice: { tone: 'ok' | 'warn' | 'error'; text: string } | null;
}

export function ApprovalsView({
  snapshot,
  busy,
  onApprove,
  onExecute,
  onToggleFault,
  onRestart,
  actionNotice,
}: ApprovalsViewProps) {
  const { actor, workspace } = snapshot;
  const [duplicateTestId] = useState('DEV-CONFIRM-01');

  const isRestrictedFromApprovals = !actor.allowed_visibility.includes('team_internal') || !actor.allowed_matters.includes('A');

  return (
    <div className="space-y-6">
      {/* Action Notice Banner */}
      {actionNotice && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm flex items-start gap-2.5 ${
            actionNotice.tone === 'ok'
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : actionNotice.tone === 'warn'
              ? 'bg-amber-50/70 border-amber-200 text-amber-900'
              : 'bg-red-50/70 border-red-200 text-red-900'
          }`}
        >
          {actionNotice.tone === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          )}
          <span className="leading-relaxed">{actionNotice.text}</span>
        </div>
      )}

      {/* Resilience & Fault Simulation Controls */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Approval Governance &amp; Idempotent Execution</h2>
          <p className="text-xs text-slate-500 mt-1">
            Only <strong className="font-medium text-slate-800">Nisha</strong> approves Matter A writes. Source updates
            invalidate stale approvals automatically. Current actor:{' '}
            <strong className="font-medium text-slate-800">{actor.name}</strong> (approve:{' '}
            {actor.may_approve_story_sandbox_actions ? 'yes' : 'no'}, execute:{' '}
            {actor.may_execute_approved_story_actions ? 'yes' : 'no'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={() => onToggleFault(!workspace.armed_fault_once)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              workspace.armed_fault_once
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            {workspace.armed_fault_once ? 'Timeout fault armed (once)' : 'Arm commit-timeout fault'}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={onRestart}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Simulate worker restart ({workspace.worker_restarts})
          </button>
        </div>
      </section>

      {isRestrictedFromApprovals ? (
        <section className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <ShieldAlert className="w-6 h-6 text-red-700 mx-auto" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">Internal governance hidden</h3>
          <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
            {actor.name} ({actor.role}) does not have <code className="font-mono">team_internal</code> access to Matter
            A approvals or tool execution records. Switch to Nisha, Dev, Arjun, or Kavya to inspect.
          </p>
        </section>
      ) : (
        <>
          {/* Approval Records */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Proposed &amp; Bound Actions</h3>
              <span className="text-xs text-slate-500 tabular-nums">
                {workspace.approval_records.length} record(s)
              </span>
            </div>

            {workspace.approval_records.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No reminder proposals staged yet. Apply story event <span className="font-mono">E05</span> (with Proactive or Adaptive mode) or ask Dev/Nisha to prepare the hearing reminder in the Workbench.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {workspace.approval_records.map((a) => {
                  const statusColor =
                    a.status === 'executed'
                      ? 'text-emerald-700'
                      : a.status === 'approved'
                      ? 'text-[#1E3A5F]'
                      : a.status === 'stale'
                      ? 'text-red-700'
                      : 'text-amber-700';

                  return (
                    <div key={a.approval_id} className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                          <span className="font-mono font-semibold text-slate-900">{a.approval_id}</span>
                          <span className="text-slate-300">·</span>
                          <span className="font-mono text-slate-600">{a.action_id}</span>
                          <span className="text-slate-300">·</span>
                          <span className={`font-medium capitalize ${statusColor}`}>{a.status}</span>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500">
                            Bound to {a.source_versions.map((s) => `${s.document_id}:${s.version}`).join(', ')}
                          </span>
                        </div>
                        <div className="text-sm font-medium text-slate-900">{a.payload.title}</div>
                        <div className="text-xs text-slate-600 tabular-nums">
                          Reminder: <strong className="font-medium text-slate-800">{formatIstShort(a.payload.remind_at)}</strong>
                          {a.payload.hearing_at && (
                            <>
                              <span className="mx-1.5 text-slate-300">·</span>
                              Hearing: {formatIstShort(a.payload.hearing_at)} ({a.payload.location})
                            </>
                          )}
                        </div>
                        {a.invalidation_reason && (
                          <p className="text-xs text-red-700 pt-0.5">{a.invalidation_reason}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy || a.status === 'executed'}
                          onClick={() => onApprove(a.approval_id)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-45 cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onExecute(a.approval_id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#1E3A5F] text-white text-xs font-medium hover:bg-[#162C49] disabled:opacity-45 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Execute
                        </button>
                        {a.status === 'executed' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onExecute(a.approval_id, duplicateTestId)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                          >
                            <CopyCheck className="w-3 h-3" />
                            Test duplicate
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Persisted State Tables: Calendar + Tasks/Memory */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-slate-400" />
                  Saved Calendar
                </h3>
                <span className="text-xs text-slate-500 tabular-nums">{workspace.calendar.length} event(s)</span>
              </div>
              <div className="divide-y divide-slate-100">
                {workspace.calendar.map((c) => (
                  <div key={c.event_id} className="px-5 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-900 text-sm">{c.title}</span>
                      <span className="font-mono text-slate-500 shrink-0">{c.event_id}</span>
                    </div>
                    <div className="mt-1 text-slate-600 tabular-nums">
                      At {formatIstShort(c.at)} · Owner: {c.owner}
                      {c.location ? ` · ${c.location}` : ''}
                    </div>
                    <div className="mt-0.5 text-slate-400">{c.source}</div>
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Tasks &amp; Memory Records</h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {workspace.tasks.length} task · {workspace.memory_records.length} memory
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {workspace.tasks.map((t) => (
                  <div key={t.task_id} className="px-5 py-3 text-xs">
                    <div className="font-medium text-slate-900 text-sm">{t.title}</div>
                    <div className="mt-0.5 text-slate-500 tabular-nums">
                      {t.task_id} · Due {t.due} · Owner: {t.owner} · {t.visibility.replace(/_/g, ' ')}
                    </div>
                  </div>
                ))}
                {workspace.memory_records.map((m) => (
                  <div key={m.memory_id} className="px-5 py-3 text-xs bg-slate-50/40">
                    <div className="text-slate-500 font-mono">
                      {m.memory_id} · {m.visibility}
                    </div>
                    <p className="mt-1 text-slate-800 leading-relaxed">{m.text}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Tool Execution Ledger */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Append-Only Tool Ledger</h3>
              <span className="text-xs text-slate-500 tabular-nums">{workspace.tool_ledger.length} entries</span>
            </div>
            {workspace.tool_ledger.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No write or guard events recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Time (IST)</th>
                      <th className="py-2.5 px-4 font-medium">Tool</th>
                      <th className="py-2.5 px-4 font-medium">Actor</th>
                      <th className="py-2.5 px-4 font-medium">Status</th>
                      <th className="py-2.5 px-4 font-medium">Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {workspace.tool_ledger.map((row) => (
                      <tr key={row.ledger_id} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                          {formatIstShort(row.timestamp)}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-800 whitespace-nowrap">
                          {row.tool_name}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{row.actor_id}</td>
                        <td
                          className={`py-2.5 px-4 font-medium whitespace-nowrap ${
                            row.status === 'committed' || row.status === 'ok'
                              ? 'text-emerald-700'
                              : row.status === 'reconciled_duplicate'
                              ? 'text-[#1E3A5F]'
                              : row.status === 'fault_timeout_after_commit'
                              ? 'text-amber-700'
                              : 'text-red-700'
                          }`}
                        >
                          {row.status.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2.5 px-4 text-slate-700 leading-snug">{row.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
