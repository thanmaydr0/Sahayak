-- Cover the composite foreign key so case deletes and event lookups stay indexed.
create index case_events_case_owner_fk_idx
  on public.case_events (case_id, owner_id);
