import { supabase } from '@/lib/supabase';
import type { AssistantAction, AssistantSource } from '@/lib/assistant';

export type CaseDomain = 'scheme' | 'rights' | 'public_service' | 'grievance' | 'other';
export type CaseStatus = 'draft' | 'active' | 'waiting' | 'resolved' | 'closed';

export type CitizenCase = {
  id: string;
  owner_id: string;
  title: string;
  summary: string | null;
  domain: CaseDomain;
  status: CaseStatus;
  state_code: string | null;
  district: string | null;
  source_ids: string[];
  created_at: string;
  updated_at: string;
};

export type CaseAction = AssistantAction & {
  id: string;
  case_id: string;
  owner_id: string;
  position: number;
  status: 'pending' | 'completed';
  due_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type CaseEvent = {
  id: string;
  case_id: string;
  owner_id: string;
  event_type: string;
  actor_kind: 'user_confirmed' | 'system_observed' | 'assistant_generated';
  summary: string;
  metadata: Record<string, unknown>;
  occurred_at: string;
};

const caseFields =
  'id, owner_id, title, summary, domain, status, state_code, district, source_ids, created_at, updated_at';

function throwIfError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function listCases(): Promise<CitizenCase[]> {
  const { data, error } = await supabase
    .from('cases')
    .select(caseFields)
    .order('updated_at', { ascending: false });
  throwIfError(error);
  return (data ?? []) as CitizenCase[];
}

export async function getCase(id: string): Promise<CitizenCase> {
  const { data, error } = await supabase.from('cases').select(caseFields).eq('id', id).single();
  throwIfError(error);
  return data as CitizenCase;
}

export async function getCaseEvents(caseId: string): Promise<CaseEvent[]> {
  const { data, error } = await supabase
    .from('case_events')
    .select('id, case_id, owner_id, event_type, actor_kind, summary, metadata, occurred_at')
    .eq('case_id', caseId)
    .order('occurred_at', { ascending: false });
  throwIfError(error);
  return (data ?? []) as CaseEvent[];
}

export async function getCaseActions(caseId: string): Promise<CaseAction[]> {
  const { data, error } = await supabase
    .from('case_actions')
    .select('id, case_id, owner_id, position, title, instructions, condition, source_ids, status, due_at, completed_at, created_at, updated_at')
    .eq('case_id', caseId)
    .order('position', { ascending: true });
  throwIfError(error);
  return (data ?? []) as CaseAction[];
}

export async function getOfficialSources(sourceIds: string[]): Promise<AssistantSource[]> {
  const uniqueIds = [...new Set(sourceIds)].filter((id) => /^[a-z0-9-]{2,80}$/.test(id));
  if (uniqueIds.length === 0) return [];
  const { data, error } = await supabase
    .from('official_sources')
    .select('source_id, title, authority, canonical_url, summary, retrieved_at, review_due_at')
    .in('source_id', uniqueIds)
    .eq('status', 'approved');
  throwIfError(error);
  return (data ?? []) as AssistantSource[];
}

export async function addCaseNote(item: CitizenCase, note: string): Promise<void> {
  const { error } = await supabase.from('case_events').insert({
    case_id: item.id,
    owner_id: item.owner_id,
    event_type: 'note_added',
    actor_kind: 'user_confirmed',
    summary: note.trim(),
  });
  throwIfError(error);
}

export type CreateCaseInput = Pick<CitizenCase, 'title' | 'summary' | 'domain' | 'state_code' | 'district'> & {
  source_ids?: string[];
  actions?: AssistantAction[];
};

export async function createCase(input: CreateCaseInput): Promise<CitizenCase> {
  const { data, error } = await supabase.rpc('create_case_with_actions', {
    p_title: input.title.trim(),
    p_summary: input.summary,
    p_domain: input.domain,
    p_state_code: input.state_code,
    p_district: input.district,
    p_source_ids: input.source_ids ?? [],
    p_actions: input.actions ?? [],
  }).single();
  throwIfError(error);
  return data as CitizenCase;
}

export async function setCaseActionStatus(actionId: string, completed: boolean): Promise<CaseAction> {
  const { data, error } = await supabase.rpc('set_case_action_status', {
    p_action_id: actionId,
    p_completed: completed,
  }).single();
  throwIfError(error);
  return data as CaseAction;
}

export async function updateCaseStatus(
  item: CitizenCase,
  status: CaseStatus,
): Promise<CitizenCase> {
  const { data, error } = await supabase
    .from('cases')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', item.id)
    .select(caseFields)
    .single();
  throwIfError(error);

  const updated = data as CitizenCase;
  await supabase.from('case_events').insert({
    case_id: item.id,
    owner_id: item.owner_id,
    event_type: 'status_changed',
    actor_kind: 'user_confirmed',
    summary: `You changed the case to ${status.replace('_', ' ')}.`,
    metadata: { from: item.status, to: status },
  });
  return updated;
}
