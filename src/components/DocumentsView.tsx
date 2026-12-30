import React, { useMemo, useState } from 'react';
import { FileText, Lock, GitCompare, ShieldCheck, ShieldX } from 'lucide-react';
import type { StoryDocument, WorkspaceSnapshotResponse } from '../types.ts';
import { testDocumentAccess } from '../api.ts';

interface DocumentsViewProps {
  snapshot: WorkspaceSnapshotResponse;
}

const KNOWN_ACCESS_PROBES = [
  { id: 'matter-a-petition', version: 'v1', label: 'Matter A · Petition (v1)', scope: 'A / matter_shared' },
  { id: 'matter-a-response', version: 'v2', label: 'Matter A · Response (v2)', scope: 'A / matter_shared' },
  { id: 'matter-a-court-notice', version: 'v2', label: 'Matter A · Amended Court Notice (v2)', scope: 'A / matter_shared' },
  { id: 'matter-b-private-note', version: 'v1', label: 'Matter B · Private Note (v1)', scope: 'B / lawyer_private' },
  { id: 'matter-b-response', version: 'v1', label: 'Matter B · Response (v1)', scope: 'B / matter_shared' },
];

export function DocumentsView({ snapshot }: DocumentsViewProps) {
  const { actor, workspace } = snapshot;
  const docs = workspace.visible_documents;
  const [selectedKey, setSelectedKey] = useState<string>(
    docs[0] ? `${docs[0].document_id}:${docs[0].version}` : ''
  );
  const [compareMode, setCompareMode] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    key: string;
    allowed: boolean;
    status: number;
    message: string;
  } | null>(null);

  const selectedDoc: StoryDocument | undefined =
    docs.find((d) => `${d.document_id}:${d.version}` === selectedKey) ?? docs[0];

  const versionPair = useMemo(() => {
    if (!selectedDoc) return null;
    const versions = docs.filter((d) => d.document_id === selectedDoc.document_id);
    if (versions.length < 2) return null;
    const sorted = [...versions].sort((a, b) => a.version.localeCompare(b.version));
    return { older: sorted[0], newer: sorted[sorted.length - 1] };
  }, [docs, selectedDoc]);

  const handleProbe = async (docId: string, version: string) => {
    const res = await testDocumentAccess(docId, version);
    setProbeResult({
      key: `${docId}:${version}`,
      allowed: res.allowed,
      status: res.status,
      message: res.allowed
        ? `Allowed (${res.status}). Returned ${res.document?.text.length} chars under ${actor.name}'s role.`
        : `Blocked (${res.status}): ${res.error}`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Document List */}
        <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Accessible Records</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {docs.length} visible · {workspace.restricted_hidden_count} hidden by RBAC
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {docs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No documents are currently accessible for {actor.name}.
              </div>
            ) : (
              docs.map((doc) => {
                const key = `${doc.document_id}:${doc.version}`;
                const active = selectedDoc && `${selectedDoc.document_id}:${selectedDoc.version}` === key;
                const isSuperseded = docs.some(
                  (other) => other.document_id === doc.document_id && other.supersedes === doc.version
                );
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setSelectedKey(key);
                      setCompareMode(false);
                    }}
                    className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                      active ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {doc.document_id}
                      </span>
                      <span className="font-mono text-xs text-slate-500 shrink-0">{doc.version}</span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span>Matter {doc.matter}</span>
                      <span className="text-slate-300">·</span>
                      <span>{doc.visibility.replace(/_/g, ' ')}</span>
                      {isSuperseded && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-amber-700">superseded</span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Document Reader / Side-by-Side Version Diff */}
        <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden min-h-[420px]">
          {selectedDoc ? (
            <>
              <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{selectedDoc.document_id}</span>
                    <span className="font-mono text-xs font-normal text-slate-500">
                      {selectedDoc.version}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 font-mono truncate tabular-nums">
                    SHA-256: {selectedDoc.text_sha256.slice(0, 24)}… · Matter {selectedDoc.matter} ·{' '}
                    {selectedDoc.visibility}
                  </p>
                </div>

                {versionPair && (
                  <button
                    type="button"
                    onClick={() => setCompareMode((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      compareMode
                        ? 'bg-[#1E3A5F] text-white border-[#1E3A5F]'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <GitCompare className="w-3.5 h-3.5" />
                    {compareMode ? 'Single View' : `Compare ${versionPair.older.version} vs ${versionPair.newer.version}`}
                  </button>
                )}
              </div>

              {compareMode && versionPair ? (
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                  <div className="p-5">
                    <div className="text-xs font-medium text-amber-700 mb-2">
                      Older · {versionPair.older.version} (superseded)
                    </div>
                    <pre className="font-legal text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                      {versionPair.older.text}
                    </pre>
                  </div>
                  <div className="p-5 bg-slate-50/40">
                    <div className="text-xs font-medium text-emerald-700 mb-2">
                      Current · {versionPair.newer.version} (active)
                    </div>
                    <pre className="font-legal text-sm text-slate-900 whitespace-pre-wrap leading-relaxed">
                      {versionPair.newer.text}
                    </pre>
                  </div>
                </div>
              ) : (
                <div className="p-6">
                  <pre className="font-legal text-[15px] text-slate-800 whitespace-pre-wrap leading-[1.75] max-w-3xl">
                    {selectedDoc.text}
                  </pre>
                </div>
              )}
            </>
          ) : (
            <div className="p-10 text-center text-sm text-slate-500">
              Select a document to inspect its verified text and SHA-256 checksum.
            </div>
          )}
        </section>
      </div>

      {/* Live Access Boundary Verifier */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Live Access Boundary Check ({actor.name})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Requests pass directly through the server RBAC middleware (<code className="font-mono">GET /api/documents/:id/:version</code>).
              Switch actors in the sidebar to verify cross-matter and visibility isolation.
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {KNOWN_ACCESS_PROBES.map((p) => (
            <button
              key={`${p.id}:${p.version}`}
              type="button"
              onClick={() => handleProbe(p.id, p.version)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-300 transition-colors cursor-pointer"
            >
              Try {p.label}
            </button>
          ))}
        </div>

        {probeResult && (
          <div
            className={`mt-4 px-4 py-3 rounded-lg border text-xs flex items-start gap-2 ${
              probeResult.allowed
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                : 'bg-red-50/70 border-red-200 text-red-900'
            }`}
          >
            {probeResult.allowed ? (
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            ) : (
              <ShieldX className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            )}
            <div>
              <div className="font-mono font-medium">{probeResult.key}</div>
              <p className="mt-0.5 leading-relaxed">{probeResult.message}</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
