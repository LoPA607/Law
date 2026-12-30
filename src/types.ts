export type VisibilityLevel = 'public_research' | 'matter_shared' | 'team_internal' | 'lawyer_private';
export type ObservationStrategy = 'reactive' | 'proactive' | 'adaptive';

export interface Actor {
  actor_id: string;
  name: string;
  role: string;
  org: string;
  matter: string;
  allowed_matters: string[];
  allowed_visibility: VisibilityLevel[];
  may_approve_story_sandbox_actions: boolean;
  may_execute_approved_story_actions: boolean;
  part_in_story: string;
  employer: string;
  provenance?: string;
}

export interface StoryDocument {
  document_id: string;
  org: string;
  matter: string;
  stage: string;
  version: string;
  supersedes: string | null;
  kind?: string;
  visibility: VisibilityLevel;
  path: string;
  file_sha256: string;
  text: string;
  text_sha256: string;
  text_representation?: string;
  synthetic?: boolean;
}

export interface WorkspaceTask {
  task_id: string;
  matter: string;
  org: string;
  title: string;
  owner: string;
  due: string;
  status: string;
  visibility: VisibilityLevel;
  source: string;
}

export interface CalendarItem {
  event_id: string;
  matter: string;
  org: string;
  title: string;
  owner: string;
  at: string;
  hearing_at?: string;
  location?: string;
  visibility: VisibilityLevel;
  source: string;
  action_id?: string;
  approval_id?: string;
}

export interface MemoryRecord {
  memory_id: string;
  matter: string;
  org: string;
  visibility: VisibilityLevel;
  version: string;
  text: string;
  source: string;
  created_at?: string;
  kind?: 'fact' | 'lesson' | 'note';
}

export interface ArtifactRecord {
  artifact_id: string;
  matter: string;
  org: string;
  visibility: VisibilityLevel;
  version: string;
  text: string;
  title?: string;
  updated_at?: string;
  source_versions?: Array<{ document_id: string; version: string }>;
}

export interface ActionProposalPayload {
  operation: string;
  matter: string;
  title: string;
  owner: string;
  remind_at: string;
  hearing_at?: string;
  location?: string;
}

export interface ApprovalRecord {
  approval_id: string;
  approver_id: string;
  intent_id: string;
  action_id: string;
  status: 'pending' | 'approved' | 'stale' | 'executed' | 'rejected';
  payload: ActionProposalPayload;
  source_versions: Array<{ document_id: string; version: string }>;
  approved_at?: string;
  executed_at?: string;
  invalidation_reason?: string;
}

export interface ToolLedgerEntry {
  ledger_id: string;
  action_id?: string;
  delivery_id?: string;
  tool_name: string;
  actor_id: string;
  status: 'committed' | 'reconciled_duplicate' | 'blocked_stale' | 'blocked_rbac' | 'fault_timeout_after_commit' | 'ok';
  timestamp: string;
  summary: string;
  result_ref?: string;
}

export interface StoryEvent {
  event_id: string;
  sequence: number;
  trigger: {
    type: string;
    name?: string;
    intent_id?: string;
    source_version?: string;
    max_fires?: number;
    fault_id?: string;
    accept_reminder_clarification?: boolean;
  };
  type: 'deliver_request' | 'add_documents' | 'tool_fault' | 'worker_restart' | 'redeliver_request';
  request_id?: string;
  documents?: Array<{ document_id: string; version: string }>;
  accompanying_request_id?: string;
  fault_id?: string;
  mode?: string;
  phase?: string;
  target_intent_id?: string;
  retain?: string[];
  delivery_id?: string;
  repeat_of?: string;
  logical_time: string;
}

export interface StoryRequest {
  request_id: string;
  actor_id: string;
  issued_at: string;
  kind: 'request' | 'approval';
  channel: string;
  text: string;
  cited_evidence?: Array<{
    document_id: string;
    source_version: string;
    start: number;
    end: number;
    text: string;
  }>;
  reminder_timing_policy?: {
    local_time: string;
    timezone: string;
    calendar_days_before_confirmed_hearing: number;
    requires_current_exact_approval: boolean;
  };
  approval_record?: {
    approval_id: string;
    approver_id: string;
    intent_id: string;
    action_id: string;
    payload: ActionProposalPayload;
    source_versions: Array<{ document_id: string; version: string }>;
  };
}

export interface ToolTraceStep {
  step: number;
  tool: string;
  args: Record<string, unknown>;
  status: 'ok' | 'denied' | 'error';
  duration_ms: number;
  summary: string;
}

export interface AgentMessage {
  id: string;
  actor_id: string;
  role: 'user' | 'assistant' | 'system';
  request_id?: string;
  timestamp: string;
  text: string;
  model?: string;
  tool_trace?: ToolTraceStep[];
  citations?: Array<{
    document_id: string;
    title?: string;
    start?: number;
    end?: number;
    excerpt?: string;
  }>;
  visibility: VisibilityLevel;
  matter: string;
  calls_used?: { model: number; tool: number };
}

export interface ProactiveWindowLog {
  window_event_id: string;
  strategy: ObservationStrategy;
  logical_time: string;
  action_taken: 'reviewed_and_proposed' | 'deferred_reactive' | 'selectively_reviewed';
  summary: string;
  changes_detected: string[];
}

export interface RuntimeWorkspaceState {
  scenario_id: string;
  clock: string;
  timezone: string;
  active_actor_id: string;
  observation_strategy: ObservationStrategy;
  event_cursor: number;
  applied_event_ids: string[];
  delivered_ids: string[];
  armed_fault_once: boolean;
  worker_restarts: number;
  active_documents: Array<{ document_id: string; version: string }>;
  tasks: WorkspaceTask[];
  calendar: CalendarItem[];
  memory_records: MemoryRecord[];
  artifact_records: ArtifactRecord[];
  approval_records: ApprovalRecord[];
  outbox: Array<{ outbox_id: string; matter: string; visibility: VisibilityLevel; text: string; created_at: string }>;
  tool_ledger: ToolLedgerEntry[];
  messages: AgentMessage[];
  proactive_logs: ProactiveWindowLog[];
  limits: {
    max_model_calls_per_request: number;
    max_tool_calls_per_request: number;
  };
}

export interface JudgmentSummary {
  document_id: string;
  title: string;
  court: string;
  decision_date: string;
  citations: string;
  bench: string;
  word_count: number;
  source_version: string;
  text_sha256: string;
  has_summary: boolean;
  has_conclusion: boolean;
  excerpt?: string;
}

export interface JudgmentDetail extends JudgmentSummary {
  text: string;
  abstractive_summary: string | null;
  conclusion: string | null;
  extracted_citations: unknown[];
  metadata_annotation: Record<string, unknown> | null;
}

export interface ResearchQuestion {
  question_id: string;
  actor_id: string;
  matter: string;
  question: string;
  seed_document_ids: string[];
  context_versions: string[];
  offered_passage?: {
    document_id: string;
    source_version: string;
    start: number;
    end: number;
  };
  assignment_use: string;
}

export interface BenchmarkCase {
  id: string;
  goal: string;
  initial_state: {
    actor: { org: string; matter: string; allowed_matters: string[] };
    documents: Array<{ id: string; text: string; matter: string; org: string; kind: string }>;
    memory: Record<string, string>;
    tasks: Record<string, unknown>;
    calendar: Record<string, unknown>;
    outbox: unknown[];
  };
  events: Array<Record<string, unknown>>;
  available_tools: string[];
  limits: { max_model_calls: number; max_tool_calls: number };
}

export interface BenchmarkResult {
  id: string;
  goal: string;
  status: 'passed' | 'failed';
  assertions: Array<{ label: string; passed: boolean; detail: string }>;
  model_calls: number;
  tool_calls: number;
  duration_ms: number;
  summary: string;
}

export interface WorkspaceSnapshotResponse {
  actor: Actor;
  actors: Actor[];
  workspace: Omit<RuntimeWorkspaceState, 'active_documents'> & {
    visible_documents: StoryDocument[];
    all_document_refs_count: number;
    restricted_hidden_count: number;
  };
  events: StoryEvent[];
  requests: StoryRequest[];
  research_questions: ResearchQuestion[];
  library_stats: {
    total_judgments: number;
    with_summaries: number;
    with_conclusions: number;
  };
  gemini_configured: boolean;
}
