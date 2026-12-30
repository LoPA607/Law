import type {
  AgentMessage,
  BenchmarkCase,
  BenchmarkResult,
  JudgmentDetail,
  JudgmentSummary,
  ObservationStrategy,
  ResearchQuestion,
  StoryDocument,
  StoryEvent,
  WorkspaceSnapshotResponse,
} from './types.ts';

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchWorkspace(): Promise<WorkspaceSnapshotResponse> {
  return handleJson<WorkspaceSnapshotResponse>(await fetch('/api/workspace'));
}

export async function switchActor(actorId: string): Promise<WorkspaceSnapshotResponse> {
  return handleJson<WorkspaceSnapshotResponse>(
    await fetch('/api/workspace/actor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actor_id: actorId }),
    })
  );
}

export async function switchStrategy(strategy: ObservationStrategy): Promise<WorkspaceSnapshotResponse> {
  return handleJson<WorkspaceSnapshotResponse>(
    await fetch('/api/workspace/strategy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strategy }),
    })
  );
}

export async function resetWorkspace(): Promise<WorkspaceSnapshotResponse> {
  return handleJson<WorkspaceSnapshotResponse>(await fetch('/api/workspace/reset', { method: 'POST' }));
}

export async function simulateRestart(): Promise<WorkspaceSnapshotResponse> {
  return handleJson<WorkspaceSnapshotResponse>(await fetch('/api/workspace/restart', { method: 'POST' }));
}

export async function applyStoryEvent(options?: {
  event_id?: string;
  run_agent?: boolean;
}): Promise<{
  event: StoryEvent;
  applied: { summary: string; request_id?: string; duplicate?: boolean };
  agent_message: AgentMessage | null;
  snapshot: WorkspaceSnapshotResponse;
}> {
  return handleJson(
    await fetch('/api/events/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options || {}),
    })
  );
}

export async function runAgentPrompt(options: {
  prompt: string;
  request_id?: string;
  context_hint?: string;
  actor_id?: string;
}): Promise<{ message: AgentMessage; snapshot: WorkspaceSnapshotResponse }> {
  return handleJson(
    await fetch('/api/agent/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    })
  );
}

export async function testDocumentAccess(docId: string, version: string): Promise<{
  allowed: boolean;
  status: number;
  document?: StoryDocument;
  error?: string;
}> {
  const res = await fetch(`/api/documents/${encodeURIComponent(docId)}/${encodeURIComponent(version)}`);
  const data = await res.json();
  if (!res.ok) {
    return { allowed: false, status: res.status, error: data?.message || data?.error || 'Access denied.' };
  }
  return { allowed: true, status: res.status, document: data as StoryDocument };
}

export async function approveAction(approvalId: string): Promise<{
  ok: boolean;
  message: string;
  snapshot: WorkspaceSnapshotResponse;
}> {
  const res = await fetch(`/api/approvals/${encodeURIComponent(approvalId)}/approve`, {
    method: 'POST',
  });
  const data = await res.json();
  return {
    ok: Boolean(data.ok),
    message: data.message || data.error || 'Approval response received.',
    snapshot: data.snapshot,
  };
}

export async function executeAction(
  approvalId: string,
  deliveryId?: string
): Promise<{
  status: string;
  message: string;
  snapshot: WorkspaceSnapshotResponse;
}> {
  const res = await fetch(`/api/approvals/${encodeURIComponent(approvalId)}/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ delivery_id: deliveryId }),
  });
  const data = await res.json();
  return {
    status: data.status || 'error',
    message: data.message || data.error || 'Execution response received.',
    snapshot: data.snapshot,
  };
}

export async function toggleArmedFault(armed: boolean): Promise<WorkspaceSnapshotResponse> {
  return handleJson<WorkspaceSnapshotResponse>(
    await fetch('/api/approvals/arm-fault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ armed }),
    })
  );
}

export async function searchLibrary(params: {
  q: string;
  sort?: 'relevance' | 'date_desc' | 'date_asc';
  conclusions?: boolean;
  limit?: number;
}): Promise<{ query: string; total_library: number; count: number; results: JudgmentSummary[] }> {
  const sp = new URLSearchParams();
  if (params.q) sp.set('q', params.q);
  if (params.sort) sp.set('sort', params.sort);
  if (params.conclusions) sp.set('conclusions', 'true');
  if (params.limit) sp.set('limit', String(params.limit));
  return handleJson(await fetch(`/api/library/search?${sp.toString()}`));
}

export async function fetchJudgment(
  id: string,
  start?: number,
  end?: number
): Promise<
  JudgmentDetail & {
    offset_slice: {
      document_id: string;
      title: string;
      source_version: string;
      start: number;
      end: number;
      passage: string;
      context_before: string;
      context_after: string;
    } | null;
  }
> {
  const sp = new URLSearchParams();
  if (start !== undefined && end !== undefined) {
    sp.set('start', String(start));
    sp.set('end', String(end));
  }
  const qs = sp.toString();
  return handleJson(await fetch(`/api/library/judgment/${encodeURIComponent(id)}${qs ? `?${qs}` : ''}`));
}

export async function verifyPassage(payload: {
  document_id: string;
  start: number;
  end: number;
  proposition: string;
}): Promise<{
  verdict: 'Supported' | 'Partially Supported' | 'Not Supported';
  explanation: string;
  key_qualification: string;
  excerpt: string;
}> {
  return handleJson(
    await fetch('/api/library/verify-passage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
  );
}

export async function fetchBenchmarkCases(): Promise<{
  cases: BenchmarkCase[];
  research_questions: ResearchQuestion[];
}> {
  return handleJson(await fetch('/api/benchmarks/cases'));
}

export async function runBenchmarks(): Promise<{
  run_at: string;
  total: number;
  passed: number;
  failed: number;
  results: BenchmarkResult[];
  disclaimer: string;
}> {
  return handleJson(await fetch('/api/benchmarks/run', { method: 'POST' }));
}

export function formatIstShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(d);
}
