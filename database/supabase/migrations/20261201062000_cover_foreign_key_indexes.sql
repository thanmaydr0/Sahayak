-- Cover child-side foreign keys flagged by the Supabase performance advisor.
create index if not exists case_actions_case_owner_fk_idx
  on public.case_actions (case_id, owner_id);

create index if not exists source_claims_source_id_idx
  on public.source_claims (source_id);
