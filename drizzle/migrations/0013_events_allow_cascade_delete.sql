create or replace function public.block_event_mutation() returns trigger language plpgsql as $$
begin
  -- allow deletes only when cascading from a removed task/organisation
  if tg_op = 'DELETE' and pg_trigger_depth() > 1 then return old; end if;
  raise exception 'execution_events is append-only';
end $$;